use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, State};

use crate::{
    app::AppState,
    debugger::{self, DebugCommand, DebugSession, DebugStartRequest},
    error::Result,
    settings::Settings,
};

#[tauri::command]
pub async fn start_debug(
    app: AppHandle,
    state: State<'_, AppState>,
    request: DebugStartRequest,
) -> Result<DebugSession> {
    let workspace = state.workspace()?;
    let settings = {
        let database = state.database()?;
        Settings::load(&database)?
    };
    let plan = debugger::create_plan(&workspace, &request, &settings)?;
    let session_id = uuid::Uuid::new_v4().to_string();
    let (event_sender, mut event_receiver) = tokio::sync::mpsc::unbounded_channel();
    let (command_sender, actor) =
        debugger::spawn_client(plan.clone(), session_id.clone(), event_sender).await?;
    state.register_debug_session(session_id.clone(), command_sender.clone())?;

    let event_app = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(event) = event_receiver.recv().await {
            if let Err(error) = event_app.emit("msv://debug-event", event) {
                eprintln!("Failed to emit debug event: {error}");
            }
        }
    });
    let cleanup_app = app.clone();
    let cleanup_id = session_id.clone();
    tauri::async_runtime::spawn(async move {
        let _ = actor.await;
        let _ = cleanup_app
            .state::<AppState>()
            .remove_debug_session(&cleanup_id);
    });

    if let Err(error) =
        debugger::request(&command_sender, "initialize", plan.initialize.clone()).await
    {
        let _ = command_sender.send(DebugCommand::Disconnect);
        return Err(error);
    }
    command_sender
        .send(DebugCommand::Launch {
            params: plan.launch.clone(),
        })
        .map_err(|_| crate::error::AppError::invalid("The debug session ended during launch."))?;
    Ok(DebugSession {
        id: session_id,
        language: plan.language,
        command: plan.display,
    })
}

#[tauri::command]
pub async fn debug_request(
    state: State<'_, AppState>,
    session_id: String,
    method: String,
    params: Value,
) -> Result<Value> {
    let sender = state.debug_sender(&session_id)?;
    debugger::request(&sender, &method, params).await
}

#[tauri::command]
pub async fn stop_debug(state: State<'_, AppState>, session_id: String) -> Result<()> {
    if let Some(sender) = state.remove_debug_session(&session_id)? {
        let _ = sender.send(DebugCommand::Disconnect);
    }
    Ok(())
}
