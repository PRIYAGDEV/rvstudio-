pub mod build;
pub mod debugger;
pub mod filesystem;
pub mod projects;
pub mod settings;
pub mod solutions;
pub mod terminal;

use tauri::State;

use crate::{
    app::{AppState, Workspace},
    error::Result,
};

#[tauri::command]
pub fn current_workspace(state: State<'_, AppState>) -> Result<Workspace> {
    state.workspace()
}
