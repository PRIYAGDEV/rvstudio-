use std::{
    io::{Read, Write},
    path::PathBuf,
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtyPair, PtySize};
use serde::{Deserialize, Serialize};
use tokio::sync::mpsc::UnboundedSender;

use crate::{
    app::Workspace,
    error::{AppError, Result},
    filesystem,
    settings::Settings,
};

const MAX_DIMENSION: u16 = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ShellKind {
    PowerShell,
    CommandPrompt,
    Bash,
}

impl ShellKind {
    pub fn parse(value: &str) -> Result<Self> {
        match value.trim().to_ascii_lowercase().as_str() {
            "powershell" => Ok(Self::PowerShell),
            "command prompt" | "commandprompt" | "cmd" => Ok(Self::CommandPrompt),
            "bash" => Ok(Self::Bash),
            _ => Err(AppError::invalid(format!(
                "Unsupported terminal shell '{value}'. Choose PowerShell, Command Prompt, or Bash."
            ))),
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::PowerShell => "PowerShell",
            Self::CommandPrompt => "Command Prompt",
            Self::Bash => "Bash",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalStartRequest {
    #[serde(default)]
    pub shell: String,
    #[serde(default = "default_rows")]
    pub rows: u16,
    #[serde(default = "default_cols")]
    pub cols: u16,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSession {
    pub id: String,
    pub shell: String,
    pub cwd: PathBuf,
    pub pid: u32,
    pub rows: u16,
    pub cols: u16,
}

#[derive(Debug, Clone)]
pub struct TerminalPlan {
    pub shell: ShellKind,
    pub program: PathBuf,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub size: PtySize,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TerminalEvent {
    Output {
        session_id: String,
        data: Vec<u8>,
    },
    Exit {
        session_id: String,
        exit_code: Option<u32>,
        signal: Option<String>,
    },
    Error {
        session_id: String,
        message: String,
    },
}

#[derive(Clone)]
pub struct TerminalHandle {
    inner: Arc<TerminalInner>,
}

struct TerminalInner {
    writer: Mutex<Box<dyn Write + Send>>,
    master: Mutex<Box<dyn MasterPty + Send>>,
    child: Mutex<Box<dyn Child + Send + Sync>>,
    pid: u32,
}

impl TerminalHandle {
    pub fn pid(&self) -> u32 {
        self.inner.pid
    }

    pub fn write(&self, data: &[u8]) -> Result<()> {
        let mut writer = self
            .inner
            .writer
            .lock()
            .map_err(|_| AppError::internal("The terminal writer lock is unavailable."))?;
        writer.write_all(data)?;
        writer.flush()?;
        Ok(())
    }

    pub fn resize(&self, rows: u16, cols: u16) -> Result<()> {
        let master = self
            .inner
            .master
            .lock()
            .map_err(|_| AppError::internal("The terminal resize lock is unavailable."))?;
        master
            .resize(size(rows, cols))
            .map_err(|error| AppError::invalid(format!("Failed to resize the terminal: {error}")))
    }

    fn kill(&self) -> Result<()> {
        let mut child = self
            .inner
            .child
            .lock()
            .map_err(|_| AppError::internal("The terminal process lock is unavailable."))?;
        if matches!(child.try_wait(), Ok(Some(_))) {
            return Ok(());
        }
        child.kill().map_err(|error| {
            AppError::invalid(format!("Failed to terminate the terminal: {error}"))
        })
    }

    #[cfg(unix)]
    fn foreground_process_group(&self) -> Option<u32> {
        let master = self.inner.master.lock().ok()?;
        u32::try_from(master.process_group_leader()?).ok()
    }
}

const fn default_rows() -> u16 {
    24
}

const fn default_cols() -> u16 {
    100
}

fn dimension(value: u16, fallback: u16) -> u16 {
    if value == 0 {
        fallback
    } else {
        value.clamp(2, MAX_DIMENSION)
    }
}

fn size(rows: u16, cols: u16) -> PtySize {
    PtySize {
        rows: dimension(rows, default_rows()),
        cols: dimension(cols, default_cols()),
        pixel_width: 0,
        pixel_height: 0,
    }
}

fn detect_program(candidates: &[&str], description: &str) -> Result<PathBuf> {
    for candidate in candidates {
        if let Ok(path) = which::which(candidate) {
            return Ok(path);
        }
    }
    Err(AppError::invalid(format!(
        "{description} was not found on PATH. Install it or choose another terminal shell."
    )))
}

fn shell_program(shell: ShellKind) -> Result<(PathBuf, Vec<String>)> {
    match shell {
        ShellKind::PowerShell => {
            let candidates: &[&str] = if cfg!(windows) {
                &["powershell.exe", "pwsh.exe", "powershell", "pwsh"]
            } else {
                &["pwsh", "powershell", "pwsh.exe", "powershell.exe"]
            };
            Ok((
                detect_program(candidates, "PowerShell")?,
                vec!["-NoLogo".to_string(), "-NoExit".to_string()],
            ))
        }
        ShellKind::CommandPrompt => {
            if !cfg!(windows) {
                return Err(AppError::invalid(
                    "Command Prompt is available only on Windows. Choose PowerShell or Bash.",
                ));
            }
            Ok((
                detect_program(&["cmd.exe", "cmd"], "Command Prompt")?,
                Vec::new(),
            ))
        }
        ShellKind::Bash => Ok((
            detect_program(&["bash", "bash.exe"], "Bash")?,
            vec!["-i".to_string()],
        )),
    }
}

pub fn create_plan(
    workspace: &Workspace,
    settings: &Settings,
    request: &TerminalStartRequest,
) -> Result<TerminalPlan> {
    let requested_shell = if request.shell.trim().is_empty() {
        settings.terminal_shell.as_str()
    } else {
        request.shell.as_str()
    };
    let shell = ShellKind::parse(requested_shell)?;
    let (program, args) = shell_program(shell)?;
    let cwd = filesystem::resolve_existing(&workspace.root, "")?;
    Ok(TerminalPlan {
        shell,
        program,
        args,
        cwd,
        size: size(request.rows, request.cols),
    })
}

fn spawn_reader(
    session_id: String,
    mut reader: Box<dyn Read + Send>,
    events: UnboundedSender<TerminalEvent>,
) {
    thread::spawn(move || {
        let mut buffer = [0_u8; 8192];
        loop {
            match reader.read(&mut buffer) {
                Ok(0) => break,
                Ok(read) => {
                    if events
                        .send(TerminalEvent::Output {
                            session_id: session_id.clone(),
                            data: buffer[..read].to_vec(),
                        })
                        .is_err()
                    {
                        break;
                    }
                }
                Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(error) => {
                    let _ = events.send(TerminalEvent::Error {
                        session_id: session_id.clone(),
                        message: format!("Terminal output reader failed: {error}"),
                    });
                    break;
                }
            }
        }
    });
}

fn spawn_wait(
    session_id: String,
    inner: Arc<TerminalInner>,
    events: UnboundedSender<TerminalEvent>,
) {
    thread::spawn(move || loop {
        let status = {
            let mut child = match inner.child.lock() {
                Ok(child) => child,
                Err(_) => {
                    let _ = events.send(TerminalEvent::Error {
                        session_id: session_id.clone(),
                        message: "The terminal process lock is unavailable.".to_string(),
                    });
                    let _ = events.send(TerminalEvent::Exit {
                        session_id,
                        exit_code: None,
                        signal: None,
                    });
                    return;
                }
            };
            child.try_wait()
        };
        match status {
            Ok(Some(status)) => {
                let _ = events.send(TerminalEvent::Exit {
                    session_id,
                    exit_code: Some(status.exit_code()),
                    signal: status.signal().map(str::to_string),
                });
                return;
            }
            Ok(None) => thread::sleep(Duration::from_millis(50)),
            Err(error) => {
                let _ = events.send(TerminalEvent::Error {
                    session_id: session_id.clone(),
                    message: format!("Terminal process wait failed: {error}"),
                });
                let _ = events.send(TerminalEvent::Exit {
                    session_id,
                    exit_code: None,
                    signal: None,
                });
                return;
            }
        }
    });
}

pub fn spawn(
    plan: TerminalPlan,
    session_id: String,
    events: UnboundedSender<TerminalEvent>,
) -> Result<(TerminalSession, TerminalHandle)> {
    let pair = native_pty_system()
        .openpty(plan.size)
        .map_err(|error| AppError::invalid(format!("Failed to create a terminal PTY: {error}")))?;
    let PtyPair { slave, master } = pair;
    let reader = master
        .try_clone_reader()
        .map_err(|error| AppError::invalid(format!("Failed to read the terminal PTY: {error}")))?;
    let writer = master.take_writer().map_err(|error| {
        AppError::invalid(format!("Failed to write to the terminal PTY: {error}"))
    })?;
    let mut command = CommandBuilder::new(&plan.program);
    command.args(&plan.args);
    command.cwd(&plan.cwd);
    command.env("TERM", "xterm-256color");
    let mut child = slave.spawn_command(command).map_err(|error| {
        AppError::invalid(format!(
            "Failed to start {} in '{}': {error}",
            plan.shell.label(),
            plan.cwd.display()
        ))
    })?;
    drop(slave);
    let Some(pid) = child.process_id() else {
        let _ = child.kill();
        return Err(AppError::internal("The terminal process has no PID."));
    };
    let inner = Arc::new(TerminalInner {
        writer: Mutex::new(writer),
        master: Mutex::new(master),
        child: Mutex::new(child),
        pid,
    });
    let handle = TerminalHandle {
        inner: inner.clone(),
    };
    let session = TerminalSession {
        id: session_id.clone(),
        shell: plan.shell.label().to_string(),
        cwd: plan.cwd,
        pid,
        rows: plan.size.rows,
        cols: plan.size.cols,
    };
    spawn_reader(session_id.clone(), reader, events.clone());
    spawn_wait(session_id, inner, events);
    Ok((session, handle))
}

pub async fn terminate(handle: &TerminalHandle) -> Result<()> {
    #[cfg(windows)]
    {
        return crate::build::terminate_process(handle.pid()).await;
    }
    #[cfg(unix)]
    {
        if let Some(group) = handle
            .foreground_process_group()
            .filter(|group| *group != handle.pid())
        {
            let _ = tokio::process::Command::new("kill")
                .arg("-KILL")
                .arg(format!("-{group}"))
                .output()
                .await;
        }
        let handle = handle.clone();
        tokio::task::spawn_blocking(move || handle.kill())
            .await
            .map_err(|error| {
                AppError::internal(format!("The terminal termination failed: {error}"))
            })?
    }
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use tempfile::tempdir;
    use tokio::sync::mpsc::UnboundedReceiver;

    use super::*;
    use crate::app::WorkspaceKind;

    fn contains(haystack: &[u8], needle: &[u8]) -> bool {
        !needle.is_empty()
            && haystack
                .windows(needle.len())
                .any(|window| window == needle)
    }

    async fn wait_for_output(
        receiver: &mut UnboundedReceiver<TerminalEvent>,
        session_id: &str,
        marker: &[u8],
    ) -> Vec<u8> {
        tokio::time::timeout(Duration::from_secs(15), async {
            let mut collected = Vec::new();
            while let Some(event) = receiver.recv().await {
                match event {
                    TerminalEvent::Output {
                        session_id: id,
                        data,
                    } if id == session_id => {
                        collected.extend_from_slice(&data);
                        if contains(&collected, marker) {
                            return collected;
                        }
                    }
                    TerminalEvent::Error { message, .. } => panic!("{message}"),
                    TerminalEvent::Exit { .. } => {
                        panic!("Terminal exited before output contained {:?}", marker)
                    }
                    _ => {}
                }
            }
            panic!("Terminal event channel closed")
        })
        .await
        .unwrap()
    }

    async fn wait_for_exit(
        receiver: &mut UnboundedReceiver<TerminalEvent>,
        session_id: &str,
    ) -> Option<u32> {
        tokio::time::timeout(Duration::from_secs(10), async {
            while let Some(event) = receiver.recv().await {
                match event {
                    TerminalEvent::Exit {
                        session_id: id,
                        exit_code,
                        ..
                    } if id == session_id => return exit_code,
                    TerminalEvent::Error { message, .. } => panic!("{message}"),
                    _ => {}
                }
            }
            panic!("Terminal event channel closed")
        })
        .await
        .unwrap()
    }

    #[test]
    fn shell_names_and_dimensions_are_validated() {
        assert_eq!(
            ShellKind::parse("PowerShell").unwrap(),
            ShellKind::PowerShell
        );
        assert_eq!(ShellKind::parse("cmd").unwrap(), ShellKind::CommandPrompt);
        assert_eq!(ShellKind::parse("bash").unwrap(), ShellKind::Bash);
        assert!(ShellKind::parse("unknown").is_err());
        assert_eq!(size(0, 0).rows, default_rows());
        assert_eq!(size(0, 0).cols, default_cols());
        assert_eq!(size(1, 9000).rows, 2);
        assert_eq!(size(1, 9000).cols, MAX_DIMENSION);
        if !cfg!(windows) {
            assert!(shell_program(ShellKind::CommandPrompt).is_err());
        }
    }

    #[test]
    fn plan_uses_the_workspace_and_selected_shell() {
        let directory = tempdir().unwrap();
        let workspace = Workspace {
            name: "Terminal".to_string(),
            root: directory.path().to_path_buf(),
            kind: WorkspaceKind::Folder,
            solution_path: None,
        };
        if !cfg!(windows) && which::which("bash").is_err() {
            return;
        }
        let mut settings = Settings::default();
        settings.terminal_shell = if cfg!(windows) {
            "PowerShell".to_string()
        } else {
            "Bash".to_string()
        };
        let plan = create_plan(
            &workspace,
            &settings,
            &TerminalStartRequest {
                shell: String::new(),
                rows: 31,
                cols: 97,
            },
        );
        let plan = plan.unwrap();
        assert_eq!(plan.cwd, directory.path());
        assert_eq!(plan.size.rows, 31);
        assert_eq!(plan.size.cols, 97);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn bash_pty_executes_commands_resizes_and_exits() {
        let directory = tempdir().unwrap();
        let (program, args) = shell_program(ShellKind::Bash).unwrap();
        let plan = TerminalPlan {
            shell: ShellKind::Bash,
            program,
            args,
            cwd: directory.path().to_path_buf(),
            size: size(24, 100),
        };
        let (events, mut receiver) = tokio::sync::mpsc::unbounded_channel();
        let (session, handle) = spawn(plan, "bash-test".to_string(), events).unwrap();
        assert_eq!(session.pid, handle.pid());
        handle.write(b"printf 'RS_TERMINAL_OK\\n'\n").unwrap();
        wait_for_output(&mut receiver, &session.id, b"RS_TERMINAL_OK").await;
        handle.resize(37, 111).unwrap();
        handle.write(b"stty size\n").unwrap();
        wait_for_output(&mut receiver, &session.id, b"37 111").await;
        handle.write(b"exit\n").unwrap();
        assert_eq!(wait_for_exit(&mut receiver, &session.id).await, Some(0));
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn multiple_ptys_keep_output_and_input_independent() {
        let directory = tempdir().unwrap();
        let (program, args) = shell_program(ShellKind::Bash).unwrap();
        let plan = TerminalPlan {
            shell: ShellKind::Bash,
            program,
            args,
            cwd: directory.path().to_path_buf(),
            size: size(24, 100),
        };
        let (events, mut receiver) = tokio::sync::mpsc::unbounded_channel();
        let (first, first_handle) =
            spawn(plan.clone(), "first".to_string(), events.clone()).unwrap();
        let (second, second_handle) = spawn(plan, "second".to_string(), events).unwrap();
        second_handle.write(b"printf 'SECOND_ONLY\\n'\n").unwrap();
        wait_for_output(&mut receiver, &second.id, b"SECOND_ONLY").await;
        first_handle.write(b"printf 'FIRST_ONLY\\n'\n").unwrap();
        wait_for_output(&mut receiver, &first.id, b"FIRST_ONLY").await;
        first_handle.write(b"exit\n").unwrap();
        second_handle.write(b"exit\n").unwrap();
        wait_for_exit(&mut receiver, &first.id).await;
        wait_for_exit(&mut receiver, &second.id).await;
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn closing_a_pty_terminates_its_process_group() {
        let directory = tempdir().unwrap();
        let (program, args) = shell_program(ShellKind::Bash).unwrap();
        let plan = TerminalPlan {
            shell: ShellKind::Bash,
            program,
            args,
            cwd: directory.path().to_path_buf(),
            size: size(24, 100),
        };
        let (events, mut receiver) = tokio::sync::mpsc::unbounded_channel();
        let (session, handle) = spawn(plan, "close-test".to_string(), events).unwrap();
        handle.write(b"sleep 30\n").unwrap();
        tokio::time::sleep(Duration::from_millis(250)).await;
        terminate(&handle).await.unwrap();
        wait_for_exit(&mut receiver, &session.id).await;
    }
}
