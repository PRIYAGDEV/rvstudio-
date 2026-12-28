use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    process::Stdio,
};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::{
    io::{AsyncBufRead, AsyncBufReadExt, AsyncRead, AsyncReadExt, AsyncWriteExt, BufReader},
    process::{Child, ChildStdin, Command},
    sync::{
        mpsc::{UnboundedReceiver, UnboundedSender},
        oneshot,
    },
    task::JoinHandle,
};

use crate::{
    app::Workspace,
    build,
    error::{AppError, Result},
    settings::Settings,
};

const MAX_HEADER_BYTES: usize = 8 * 1024;
const MAX_BODY_BYTES: usize = 16 * 1024 * 1024;

pub enum DebugCommand {
    Request {
        method: String,
        params: Value,
        response: oneshot::Sender<Result<Value>>,
    },
    Launch {
        params: Value,
    },
    Disconnect,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugEvent {
    pub session_id: String,
    pub kind: String,
    pub body: Value,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugSession {
    pub id: String,
    pub language: String,
    pub command: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DebugStartRequest {
    pub project_path: Option<String>,
    pub configuration: String,
}

#[derive(Debug, Clone)]
pub struct AdapterSpec {
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
}

#[derive(Debug, Clone)]
pub struct DebugPlan {
    pub adapter: AdapterSpec,
    pub initialize: Value,
    pub launch: Value,
    pub language: String,
    pub display: String,
}

fn detect_program(candidates: &[&str], message: &str) -> Result<PathBuf> {
    for candidate in candidates {
        if let Ok(path) = which::which(candidate) {
            return Ok(path);
        }
    }
    Err(AppError::invalid(message))
}

fn custom_adapter(settings: &Settings, root: &Path) -> Result<Option<AdapterSpec>> {
    if settings.debug_adapter_path.trim().is_empty() {
        return Ok(None);
    }
    let program = which::which(settings.debug_adapter_path.trim()).map_err(|_| {
        AppError::invalid(format!(
            "The configured debug adapter '{}' was not found.",
            settings.debug_adapter_path
        ))
    })?;
    let args = shell_words::split(&settings.debug_adapter_args)
        .map_err(|error| AppError::invalid(format!("Invalid debug adapter arguments: {error}")))?;
    Ok(Some(AdapterSpec {
        program,
        args,
        cwd: root.to_path_buf(),
    }))
}

fn initialize_params(language: &str) -> Value {
    json!({
        "clientID": "msv",
        "clientName": "My Visual Studio",
        "adapterID": language,
        "locale": "en",
        "linesStartAt1": true,
        "columnsStartAt1": true,
        "pathFormat": "path",
        "supportsVariableType": true,
        "supportsVariablePaging": false,
        "supportsRunInTerminalRequest": false
    })
}

fn python_plan(root: &Path, settings: &Settings) -> Result<DebugPlan> {
    let program = root.join("main.py");
    if !program.is_file() {
        return Err(AppError::invalid(
            "The Python project does not contain main.py.",
        ));
    }
    let adapter = match custom_adapter(settings, root)? {
        Some(adapter) => adapter,
        None => {
            let python = detect_program(
                &["python3", "python"],
                "Python was not found on PATH. Install Python or configure a debug adapter.",
            )?;
            let check = std::process::Command::new(&python)
                .args(["-c", "import debugpy"])
                .output()?;
            if !check.status.success() {
                return Err(AppError::invalid(
                    "Python debugging requires debugpy. Install it with 'python -m pip install debugpy' or configure a custom DAP adapter in Options.",
                ));
            }
            AdapterSpec {
                program: python,
                args: vec!["-m".to_string(), "debugpy.adapter".to_string()],
                cwd: root.to_path_buf(),
            }
        }
    };
    Ok(DebugPlan {
        display: format!("Python: {}", program.to_string_lossy()),
        adapter,
        initialize: initialize_params("python"),
        launch: json!({
            "type": "python",
            "request": "launch",
            "name": "MSV Python",
            "program": program,
            "cwd": root,
            "console": "internalConsole",
            "justMyCode": true
        }),
        language: "python".to_string(),
    })
}

fn native_binary(root: &Path, workspace: &Workspace, configuration: &str) -> Result<PathBuf> {
    if root.join("Cargo.toml").is_file() {
        let manifest: toml::Value =
            toml::from_str(&std::fs::read_to_string(root.join("Cargo.toml"))?)
                .map_err(|error| AppError::invalid(format!("Invalid Cargo.toml: {error}")))?;
        let name = manifest
            .get("package")
            .and_then(|package| package.get("name"))
            .and_then(|name| name.as_str())
            .ok_or_else(|| AppError::invalid("Cargo.toml has no package.name."))?;
        Ok(root
            .join("target")
            .join(configuration.to_lowercase())
            .join(format!("{name}{}", std::env::consts::EXE_EXTENSION)))
    } else {
        Ok(root.join("target").join("msv").join(format!(
            "{}{}",
            workspace.name,
            std::env::consts::EXE_EXTENSION
        )))
    }
}

fn native_plan(
    root: &Path,
    workspace: &Workspace,
    settings: &Settings,
    configuration: &str,
) -> Result<DebugPlan> {
    let program = native_binary(root, workspace, configuration)?;
    if !program.is_file() {
        return Err(AppError::invalid(format!(
            "Debug target '{}' does not exist. Build the project in {} configuration first.",
            program.to_string_lossy(),
            configuration
        )));
    }
    let adapter = match custom_adapter(settings, root)? {
        Some(adapter) => adapter,
        None => AdapterSpec {
            program: detect_program(
                &["lldb-dap", "lldb-vscode", "codelldb"],
                "Native debugging requires lldb-dap, lldb-vscode, or CodeLLDB on PATH. Install an adapter or configure its path in Options.",
            )?,
            args: Vec::new(),
            cwd: root.to_path_buf(),
        },
    };
    Ok(DebugPlan {
        display: format!("Native: {}", program.to_string_lossy()),
        adapter,
        initialize: initialize_params("lldb"),
        launch: json!({
            "type": "lldb",
            "request": "launch",
            "name": "MSV Native",
            "program": program,
            "cwd": root,
            "stopOnEntry": false,
            "initCommands": [],
            "preRunCommands": []
        }),
        language: "native".to_string(),
    })
}

fn javascript_plan(root: &Path, settings: &Settings) -> Result<DebugPlan> {
    let program = root.join("index.js");
    if !program.is_file() {
        return Err(AppError::invalid(
            "The JavaScript project does not contain index.js.",
        ));
    }
    let adapter = match custom_adapter(settings, root)? {
        Some(adapter) => adapter,
        None => AdapterSpec {
            program: detect_program(
                &["js-debug", "js-debug-adapter"],
                "JavaScript debugging requires JS Debug on PATH or a custom DAP adapter configured in Options.",
            )?,
            args: Vec::new(),
            cwd: root.to_path_buf(),
        },
    };
    Ok(DebugPlan {
        display: format!("Node.js: {}", program.to_string_lossy()),
        adapter,
        initialize: initialize_params("node"),
        launch: json!({
            "type": "node",
            "request": "launch",
            "name": "MSV Node.js",
            "program": program,
            "cwd": root,
            "console": "internalConsole"
        }),
        language: "javascript".to_string(),
    })
}

pub fn create_plan(
    workspace: &Workspace,
    request: &DebugStartRequest,
    settings: &Settings,
) -> Result<DebugPlan> {
    if !request.configuration.eq_ignore_ascii_case("debug")
        && !request.configuration.eq_ignore_ascii_case("release")
    {
        return Err(AppError::invalid("Configuration must be Debug or Release."));
    }
    let root = build::project_root(workspace, request.project_path.as_deref())?;
    if root.join("main.py").is_file() {
        python_plan(&root, settings)
    } else if root.join("Cargo.toml").is_file()
        || root.join("main.c").is_file()
        || root.join("main.cpp").is_file()
    {
        native_plan(&root, workspace, settings, &request.configuration)
    } else if root.join("index.js").is_file() || root.join("package.json").is_file() {
        javascript_plan(&root, settings)
    } else {
        Err(AppError::invalid(
            "No debuggable Python, native, or JavaScript project was detected.",
        ))
    }
}

pub fn encode_message(value: &Value) -> Result<Vec<u8>> {
    let body = serde_json::to_vec(value)?;
    let mut framed = format!("Content-Length: {}\r\n\r\n", body.len()).into_bytes();
    framed.extend(body);
    Ok(framed)
}

pub async fn read_message<R>(reader: &mut R) -> Result<Option<Value>>
where
    R: AsyncBufRead + Unpin,
{
    let mut content_length = None;
    let mut header_bytes = 0;
    loop {
        let mut line = String::new();
        let read = reader.read_line(&mut line).await?;
        if read == 0 {
            if header_bytes == 0 {
                return Ok(None);
            }
            return Err(AppError::invalid("Unexpected EOF in DAP headers."));
        }
        header_bytes += read;
        if header_bytes > MAX_HEADER_BYTES {
            return Err(AppError::invalid("DAP headers are too large."));
        }
        if line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.eq_ignore_ascii_case("Content-Length") {
                content_length = Some(
                    value
                        .trim()
                        .parse::<usize>()
                        .map_err(|_| AppError::invalid("Invalid DAP Content-Length header."))?,
                );
            }
        }
    }
    let length =
        content_length.ok_or_else(|| AppError::invalid("DAP message has no Content-Length."))?;
    if length > MAX_BODY_BYTES {
        return Err(AppError::invalid("DAP message body is too large."));
    }
    let mut body = vec![0; length];
    reader.read_exact(&mut body).await?;
    Ok(Some(serde_json::from_slice(&body)?))
}

async fn write_frame(stdin: &mut ChildStdin, value: &Value) -> Result<()> {
    stdin.write_all(&encode_message(value)?).await?;
    stdin.flush().await?;
    Ok(())
}

async fn write_request(
    stdin: &mut ChildStdin,
    next_seq: &mut i64,
    method: &str,
    params: Value,
    pending: &mut HashMap<i64, oneshot::Sender<Result<Value>>>,
    response: Option<oneshot::Sender<Result<Value>>>,
) -> Result<i64> {
    let seq = *next_seq;
    *next_seq += 1;
    write_frame(
        stdin,
        &json!({
            "seq": seq,
            "type": "request",
            "command": method,
            "arguments": params
        }),
    )
    .await?;
    if let Some(response) = response {
        pending.insert(seq, response);
    }
    Ok(seq)
}

fn event(session_id: &str, kind: &str, body: Value) -> DebugEvent {
    DebugEvent {
        session_id: session_id.to_string(),
        kind: kind.to_string(),
        body,
    }
}

fn response_error(message: &Value) -> String {
    let summary = message
        .get("message")
        .and_then(|value| value.as_str())
        .unwrap_or("Debug adapter request failed");
    message
        .get("body")
        .and_then(|body| body.get("error"))
        .and_then(|error| error.get("format"))
        .and_then(|value| value.as_str())
        .map(|detail| format!("{summary}: {detail}"))
        .unwrap_or_else(|| summary.to_string())
}

enum Incoming {
    Message(Value),
    Error(String),
    Closed,
}

async fn read_incoming<R>(reader: R, sender: UnboundedSender<Incoming>)
where
    R: AsyncRead + Unpin,
{
    let mut reader = BufReader::new(reader);
    loop {
        match read_message(&mut reader).await {
            Ok(Some(message)) => {
                if sender.send(Incoming::Message(message)).is_err() {
                    break;
                }
            }
            Ok(None) => {
                let _ = sender.send(Incoming::Closed);
                break;
            }
            Err(error) => {
                let _ = sender.send(Incoming::Error(error.to_string()));
                let _ = sender.send(Incoming::Closed);
                break;
            }
        }
    }
}

async fn read_stderr<R>(reader: R, session_id: String, events: UnboundedSender<DebugEvent>)
where
    R: AsyncRead + Unpin,
{
    let mut lines = BufReader::new(reader).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        if events
            .send(event(
                &session_id,
                "output",
                json!({"category": "stderr", "output": format!("{line}\n")}),
            ))
            .is_err()
        {
            break;
        }
    }
}

async fn run_actor(
    mut child: Child,
    mut stdin: ChildStdin,
    mut commands: UnboundedReceiver<DebugCommand>,
    mut incoming: UnboundedReceiver<Incoming>,
    reader_task: JoinHandle<()>,
    stderr_task: JoinHandle<()>,
    events: UnboundedSender<DebugEvent>,
    session_id: String,
) {
    let mut next_seq = 1;
    let mut pending = HashMap::new();
    let reason = loop {
        tokio::select! {
            command = commands.recv() => {
                match command {
                    Some(DebugCommand::Request { method, params, response }) => {
                        if let Err(error) = write_request(&mut stdin, &mut next_seq, &method, params, &mut pending, Some(response)).await {
                            break error.to_string();
                        }
                    }
                    Some(DebugCommand::Launch { params }) => {
                        if let Err(error) = write_request(&mut stdin, &mut next_seq, "launch", params, &mut pending, None).await {
                            break error.to_string();
                        }
                        let _ = events.send(event(&session_id, "started", json!({})));
                    }
                    Some(DebugCommand::Disconnect) | None => break "Disconnected".to_string(),
                }
            }
            message = incoming.recv() => {
                match message {
                    Some(Incoming::Message(message)) => {
                        let message_type = message.get("type").and_then(|value| value.as_str()).unwrap_or_default();
                        if message_type == "response" {
                            let request_seq = message.get("request_seq").and_then(|value| value.as_i64()).unwrap_or_default();
                            let success = message.get("success").and_then(|value| value.as_bool()).unwrap_or(false);
                            if let Some(response) = pending.remove(&request_seq) {
                                if success {
                                    let _ = response.send(Ok(message.get("body").cloned().unwrap_or(Value::Null)));
                                } else {
                                    let _ = response.send(Err(AppError::invalid(response_error(&message))));
                                }
                            } else if !success {
                                let _ = events.send(event(&session_id, "error", json!({"message": response_error(&message)})));
                            }
                        } else if message_type == "event" {
                            let name = message.get("event").and_then(|value| value.as_str()).unwrap_or_default().to_string();
                            let body = message.get("body").cloned().unwrap_or(Value::Null);
                            let terminated = name == "terminated";
                            let _ = events.send(event(&session_id, "event", json!({"event": name, "body": body})));
                            if terminated {
                                break "Terminated".to_string();
                            }
                        } else if message_type == "request" {
                            let seq = next_seq;
                            next_seq += 1;
                            let request_seq = message.get("seq").and_then(|value| value.as_i64()).unwrap_or_default();
                            let command = message.get("command").and_then(|value| value.as_str()).unwrap_or_default();
                            let _ = write_frame(&mut stdin, &json!({
                                "seq": seq,
                                "type": "response",
                                "request_seq": request_seq,
                                "command": command,
                                "success": false,
                                "message": "Unsupported reverse request"
                            })).await;
                        }
                    }
                    Some(Incoming::Error(error)) => {
                        let _ = events.send(event(&session_id, "error", json!({"message": error})));
                    }
                    Some(Incoming::Closed) | None => break "Adapter connection closed".to_string(),
                }
            }
        }
    };
    reader_task.abort();
    stderr_task.abort();
    let _ = child.kill().await;
    let _ = child.wait().await;
    let _ = events.send(event(&session_id, "ended", json!({"reason": reason})));
}

pub async fn spawn_client(
    plan: DebugPlan,
    session_id: String,
    events: UnboundedSender<DebugEvent>,
) -> Result<(UnboundedSender<DebugCommand>, JoinHandle<()>)> {
    let mut child = Command::new(&plan.adapter.program)
        .args(&plan.adapter.args)
        .current_dir(&plan.adapter.cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .spawn()
        .map_err(|error| AppError::invalid(format!("Failed to start debug adapter: {error}")))?;
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| AppError::internal("Debug adapter stdin is unavailable."))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| AppError::internal("Debug adapter stdout is unavailable."))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| AppError::internal("Debug adapter stderr is unavailable."))?;
    let (command_sender, command_receiver) = tokio::sync::mpsc::unbounded_channel();
    let (incoming_sender, incoming_receiver) = tokio::sync::mpsc::unbounded_channel();
    let reader_task = tokio::spawn(read_incoming(stdout, incoming_sender));
    let stderr_task = tokio::spawn(read_stderr(stderr, session_id.clone(), events.clone()));
    let actor = tokio::spawn(run_actor(
        child,
        stdin,
        command_receiver,
        incoming_receiver,
        reader_task,
        stderr_task,
        events,
        session_id,
    ));
    Ok((command_sender, actor))
}

pub async fn request(
    sender: &UnboundedSender<DebugCommand>,
    method: &str,
    params: Value,
) -> Result<Value> {
    let (response, receiver) = oneshot::channel();
    sender
        .send(DebugCommand::Request {
            method: method.to_string(),
            params,
            response,
        })
        .map_err(|_| AppError::invalid("The debug session is no longer running."))?;
    receiver
        .await
        .map_err(|_| AppError::invalid("The debug request was canceled."))?
}

#[cfg(test)]
mod tests {
    use tempfile::tempdir;

    use super::*;
    use crate::app::WorkspaceKind;

    #[tokio::test]
    async fn dap_frames_round_trip() {
        let value = json!({"seq": 1, "type": "response", "success": true, "body": {"value": 42}});
        let encoded = encode_message(&value).unwrap();
        let mut reader = BufReader::new(encoded.as_slice());
        assert_eq!(read_message(&mut reader).await.unwrap(), Some(value));
        assert_eq!(read_message(&mut reader).await.unwrap(), None);
    }

    #[test]
    fn python_plan_uses_real_program_and_custom_adapter() {
        let directory = tempdir().unwrap();
        std::fs::write(directory.path().join("main.py"), "print('hello')\n").unwrap();
        let python = which::which("python3")
            .or_else(|_| which::which("python"))
            .unwrap();
        let mut settings = Settings::default();
        settings.debug_adapter_path = python.to_string_lossy().into_owned();
        settings.debug_adapter_args = "-m debugpy.adapter".to_string();
        let workspace = Workspace {
            name: "Sample".to_string(),
            root: directory.path().to_path_buf(),
            kind: WorkspaceKind::Folder,
            solution_path: None,
        };
        let plan = create_plan(
            &workspace,
            &DebugStartRequest {
                project_path: None,
                configuration: "Debug".to_string(),
            },
            &settings,
        )
        .unwrap();
        assert_eq!(plan.language, "python");
        assert_eq!(
            plan.launch["program"],
            directory.path().join("main.py").to_string_lossy().as_ref()
        );
        assert_eq!(plan.adapter.args, ["-m", "debugpy.adapter"]);
    }

    async fn wait_for_event(receiver: &mut UnboundedReceiver<DebugEvent>, name: &str) -> Value {
        tokio::time::timeout(std::time::Duration::from_secs(20), async {
            while let Some(event) = receiver.recv().await {
                if event.kind == "event" && event.body["event"] == name {
                    return event.body["body"].clone();
                }
            }
            panic!("Debug event channel closed while waiting for {name}");
        })
        .await
        .unwrap_or_else(|_| panic!("Timed out waiting for debug event {name}"))
    }

    #[tokio::test]
    async fn python_debugger_breaks_steps_and_inspects_real_variables() {
        let directory = tempdir().unwrap();
        let program = directory.path().join("main.py");
        std::fs::write(
            &program,
            "def compute(value):\n    result = value + 2\n    return result\nvalue = 40\nvalue = compute(value)\nprint(value)\n",
        )
        .unwrap();
        let workspace = Workspace {
            name: "Sample".to_string(),
            root: directory.path().to_path_buf(),
            kind: WorkspaceKind::Folder,
            solution_path: None,
        };
        let request_data = DebugStartRequest {
            project_path: None,
            configuration: "Debug".to_string(),
        };
        let Ok(plan) = create_plan(&workspace, &request_data, &Settings::default()) else {
            return;
        };
        let session_id = "integration".to_string();
        let (event_sender, mut event_receiver) = tokio::sync::mpsc::unbounded_channel();
        let (sender, actor) = spawn_client(plan.clone(), session_id, event_sender)
            .await
            .unwrap();
        request(&sender, "initialize", plan.initialize.clone())
            .await
            .unwrap();
        sender
            .send(DebugCommand::Launch {
                params: plan.launch.clone(),
            })
            .unwrap();
        let breakpoints = request(
            &sender,
            "setBreakpoints",
            json!({
                "source": {"path": program},
                "breakpoints": [{"line": 5}],
                "sourceModified": false
            }),
        )
        .await
        .unwrap();
        assert_eq!(breakpoints["breakpoints"][0]["verified"], true);
        request(&sender, "configurationDone", json!({}))
            .await
            .unwrap();
        let stopped = wait_for_event(&mut event_receiver, "stopped").await;
        let thread_id = stopped["threadId"].as_i64().unwrap();
        let stack = request(
            &sender,
            "stackTrace",
            json!({"threadId": thread_id, "startFrame": 0, "levels": 20}),
        )
        .await
        .unwrap();
        let frame_id = stack["stackFrames"][0]["id"].as_i64().unwrap();
        let scopes = request(&sender, "scopes", json!({"frameId": frame_id}))
            .await
            .unwrap();
        let locals = scopes["scopes"]
            .as_array()
            .unwrap()
            .iter()
            .find(|scope| scope["name"] == "Locals")
            .unwrap();
        let variables = request(
            &sender,
            "variables",
            json!({"variablesReference": locals["variablesReference"]}),
        )
        .await
        .unwrap();
        let value = variables["variables"]
            .as_array()
            .unwrap()
            .iter()
            .find(|variable| variable["name"] == "value")
            .unwrap();
        assert_eq!(value["value"], "40");
        let watch = request(
            &sender,
            "evaluate",
            json!({"expression": "value", "frameId": frame_id, "context": "watch"}),
        )
        .await
        .unwrap();
        assert_eq!(watch["result"], "40");

        request(&sender, "stepIn", json!({"threadId": thread_id}))
            .await
            .unwrap();
        wait_for_event(&mut event_receiver, "stopped").await;
        let stack = request(
            &sender,
            "stackTrace",
            json!({"threadId": thread_id, "startFrame": 0, "levels": 20}),
        )
        .await
        .unwrap();
        assert_eq!(stack["stackFrames"][0]["name"], "compute");
        let frame_id = stack["stackFrames"][0]["id"].as_i64().unwrap();
        request(&sender, "next", json!({"threadId": thread_id}))
            .await
            .unwrap();
        wait_for_event(&mut event_receiver, "stopped").await;
        let watch = request(
            &sender,
            "evaluate",
            json!({"expression": "result", "frameId": frame_id, "context": "watch"}),
        )
        .await
        .unwrap();
        assert_eq!(watch["result"], "42");
        request(&sender, "stepOut", json!({"threadId": thread_id}))
            .await
            .unwrap();
        wait_for_event(&mut event_receiver, "stopped").await;
        request(&sender, "continue", json!({"threadId": thread_id}))
            .await
            .unwrap();
        wait_for_event(&mut event_receiver, "terminated").await;
        let _ = sender.send(DebugCommand::Disconnect);
        let _ = tokio::time::timeout(std::time::Duration::from_secs(5), actor).await;
    }
}
