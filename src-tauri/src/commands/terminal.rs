use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::{
    app::AppState,
    error::{AppError, Result},
    settings::Settings,
    terminal::{self, TerminalEvent, TerminalSession, TerminalStartRequest},
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TerminalEventPayload {
    session_id: String,
    kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    data: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    exit_code: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    signal: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

fn event_parts(event: TerminalEvent) -> (String, bool, TerminalEventPayload) {
    match event {
        TerminalEvent::Output { session_id, data } => (
            session_id.clone(),
            false,
            TerminalEventPayload {
                session_id,
                kind: "output",
                data: Some(STANDARD.encode(data)),
                exit_code: None,
                signal: None,
                message: None,
            },
        ),
        TerminalEvent::Exit {
            session_id,
            exit_code,
            signal,
        } => (
            session_id.clone(),
            true,
            TerminalEventPayload {
                session_id,
                kind: "exit",
                data: None,
                exit_code,
                signal,
                message: None,
            },
        ),
        TerminalEvent::Error {
            session_id,
            message,
        } => (
            session_id.clone(),
            false,
            TerminalEventPayload {
                session_id,
                kind: "error",
                data: None,
                exit_code: None,
                signal: None,
                message: Some(message),
            },
        ),
    }
}

#[tauri::command]
pub async fn start_terminal(
    app: AppHandle,
    state: State<'_, AppState>,
    request: TerminalStartRequest,
) -> Result<TerminalSession> {
    let workspace = state.workspace()?;
    let settings = {
        let database = state.database()?;
        Settings::load(&database)?
    };
    let plan = terminal::create_plan(&workspace, &settings, &request)?;
    let session_id = uuid::Uuid::new_v4().to_string();
    let (event_sender, mut event_receiver) = tokio::sync::mpsc::unbounded_channel();
    let spawn_id = session_id.clone();
    let (session, handle) =
        tokio::task::spawn_blocking(move || terminal::spawn(plan, spawn_id, event_sender))
            .await
            .map_err(|error| {
                AppError::internal(format!("The terminal worker failed: {error}"))
            })??;
    if let Err(error) = state.register_terminal(session.id.clone(), handle.clone()) {
        let _ = terminal::terminate(&handle).await;
        return Err(error);
    }
    let event_app = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = event_receiver.recv().await {
            let (session_id, exited, payload) = event_parts(event);
            if let Err(error) = event_app.emit("msv://terminal-event", payload) {
                eprintln!("Failed to emit terminal event: {error}");
            }
            if exited {
                let _ = event_app.state::<AppState>().remove_terminal(&session_id);
            }
        }
    });
    Ok(session)
}

#[tauri::command]
pub async fn write_terminal(
    state: State<'_, AppState>,
    session_id: String,
    data: String,
) -> Result<()> {
    let handle = state.terminal(&session_id)?;
    tokio::task::spawn_blocking(move || handle.write(data.as_bytes()))
        .await
        .map_err(|error| AppError::internal(format!("The terminal writer failed: {error}")))?
}

#[tauri::command]
pub async fn resize_terminal(
    state: State<'_, AppState>,
    session_id: String,
    rows: u16,
    cols: u16,
) -> Result<()> {
    let handle = state.terminal(&session_id)?;
    tokio::task::spawn_blocking(move || handle.resize(rows, cols))
        .await
        .map_err(|error| AppError::internal(format!("The terminal resize failed: {error}")))?
}

#[tauri::command]
pub async fn close_terminal(state: State<'_, AppState>, session_id: String) -> Result<()> {
    let handle = state
        .remove_terminal(&session_id)?
        .ok_or_else(|| AppError::invalid("The terminal is no longer running."))?;
    terminal::terminate(&handle).await
}
