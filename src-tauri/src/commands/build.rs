use std::time::Instant;

use tauri::{AppHandle, Emitter, Manager, State};
use tokio::io::{AsyncBufReadExt, AsyncRead, BufReader};

use crate::{
    app::AppState,
    build::{
        self, BuildCompleted, BuildOutputEvent, BuildRequest, BuildSession, CommandSpec, Diagnostic,
    },
    error::{AppError, Result},
};

fn emit<S>(app: &AppHandle, event: &str, payload: S)
where
    S: serde::Serialize + Clone,
{
    if let Err(error) = app.emit(event, payload) {
        eprintln!("Failed to emit {event}: {error}");
    }
}

fn output(app: &AppHandle, session_id: &str, stream: &str, line: impl Into<String>) {
    emit(
        app,
        "msv://build-output",
        BuildOutputEvent {
            session_id: session_id.to_string(),
            stream: stream.to_string(),
            line: line.into(),
        },
    );
}

fn completed(
    app: &AppHandle,
    session_id: &str,
    success: bool,
    exit_code: Option<i32>,
    diagnostics: Vec<Diagnostic>,
    started: Instant,
    command: &str,
) {
    emit(
        app,
        "msv://build-complete",
        BuildCompleted {
            session_id: session_id.to_string(),
            success,
            exit_code,
            diagnostics,
            duration_ms: started.elapsed().as_millis(),
            command: command.to_string(),
        },
    );
}

async fn read_stream<R>(
    reader: R,
    app: AppHandle,
    session_id: String,
    stream: &'static str,
) -> Vec<String>
where
    R: AsyncRead + Unpin,
{
    let mut lines = BufReader::new(reader).lines();
    let mut collected = Vec::new();
    loop {
        match lines.next_line().await {
            Ok(Some(line)) => {
                output(&app, &session_id, stream, line.clone());
                if collected.len() < 10_000 {
                    collected.push(line);
                }
            }
            Ok(None) => break,
            Err(error) => {
                output(
                    &app,
                    &session_id,
                    "stderr",
                    format!("Output reader error: {error}"),
                );
                break;
            }
        }
    }
    collected
}

fn command(process: &CommandSpec) -> tokio::process::Command {
    let mut command = tokio::process::Command::new(&process.program);
    command
        .args(&process.args)
        .current_dir(&process.cwd)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        .kill_on_drop(true);
    #[cfg(unix)]
    command.process_group(0);
    command
}

async fn run_plan(
    app: AppHandle,
    session_id: String,
    plan: build::BuildPlan,
    workspace_root: std::path::PathBuf,
) {
    let started = Instant::now();
    let display = plan.display();
    if let Err(error) = build::prepare_plan(&plan).await {
        output(&app, &session_id, "stderr", error.to_string());
        completed(
            &app,
            &session_id,
            false,
            None,
            Vec::new(),
            started,
            &display,
        );
        return;
    }
    let mut diagnostics = Vec::new();
    for step in &plan.steps {
        output(&app, &session_id, "stdout", format!("$ {}", step.display()));
        let mut child = match command(step).spawn() {
            Ok(child) => child,
            Err(error) => {
                output(&app, &session_id, "stderr", error.to_string());
                completed(
                    &app,
                    &session_id,
                    false,
                    None,
                    diagnostics,
                    started,
                    &display,
                );
                return;
            }
        };
        let pid = child
            .id()
            .ok_or_else(|| AppError::internal("The build process has no PID."));
        let pid = match pid {
            Ok(pid) => pid,
            Err(error) => {
                output(&app, &session_id, "stderr", error.to_string());
                completed(
                    &app,
                    &session_id,
                    false,
                    None,
                    diagnostics,
                    started,
                    &display,
                );
                return;
            }
        };
        if let Err(error) = app
            .state::<AppState>()
            .register_build_process(session_id.clone(), pid)
        {
            output(&app, &session_id, "stderr", error.to_string());
            let _ = child.kill().await;
            completed(
                &app,
                &session_id,
                false,
                None,
                diagnostics,
                started,
                &display,
            );
            return;
        }
        let stdout = child.stdout.take();
        let stderr = child.stderr.take();
        let stdout_task = stdout.map(|stdout| {
            tokio::spawn(read_stream(
                stdout,
                app.clone(),
                session_id.clone(),
                "stdout",
            ))
        });
        let stderr_task = stderr.map(|stderr| {
            tokio::spawn(read_stream(
                stderr,
                app.clone(),
                session_id.clone(),
                "stderr",
            ))
        });
        let status = child.wait().await;
        let _ = app.state::<AppState>().remove_build_process(&session_id);
        let status = match status {
            Ok(status) => status,
            Err(error) => {
                output(&app, &session_id, "stderr", error.to_string());
                completed(
                    &app,
                    &session_id,
                    false,
                    None,
                    diagnostics,
                    started,
                    &display,
                );
                return;
            }
        };
        let stdout = match stdout_task {
            Some(task) => task.await.unwrap_or_default(),
            None => Vec::new(),
        };
        let stderr = match stderr_task {
            Some(task) => task.await.unwrap_or_default(),
            None => Vec::new(),
        };
        let mut parsed = build::parse_diagnostics(
            &stdout
                .into_iter()
                .chain(stderr)
                .collect::<Vec<_>>()
                .join("\n"),
        );
        for diagnostic in &mut parsed {
            let path = std::path::PathBuf::from(&diagnostic.path);
            if path.is_absolute() {
                if let Ok(relative) = path.strip_prefix(&workspace_root) {
                    diagnostic.path = relative.to_string_lossy().replace('\\', "/");
                }
            }
        }
        diagnostics.extend(parsed);
        if !status.success() {
            completed(
                &app,
                &session_id,
                false,
                status.code(),
                diagnostics,
                started,
                &display,
            );
            return;
        }
    }
    completed(
        &app,
        &session_id,
        true,
        Some(0),
        diagnostics,
        started,
        &display,
    );
}

#[tauri::command]
pub async fn start_build(
    app: AppHandle,
    state: State<'_, AppState>,
    request: BuildRequest,
) -> Result<BuildSession> {
    let workspace = state.workspace()?;
    let plan = build::create_plan(&workspace, &request)?;
    let session = BuildSession {
        id: uuid::Uuid::new_v4().to_string(),
        command: plan.display(),
        cwd: plan.cwd.clone(),
    };
    let task_app = app.clone();
    let task_id = session.id.clone();
    let workspace_root = workspace.root.clone();
    tauri::async_runtime::spawn(async move {
        run_plan(task_app, task_id, plan, workspace_root).await;
    });
    Ok(session)
}

#[tauri::command]
pub async fn cancel_build(state: State<'_, AppState>, session_id: String) -> Result<()> {
    let pid = state.build_process(&session_id)?;
    build::terminate_process(pid).await
}
