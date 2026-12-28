use tauri::State;

use crate::{app::AppState, error::Result, settings::Settings};

#[tauri::command]
pub fn get_settings(state: State<'_, AppState>) -> Result<Settings> {
    let database = state.database()?;
    Settings::load(&database)
}

#[tauri::command]
pub fn update_settings(state: State<'_, AppState>, settings: Settings) -> Result<Settings> {
    let database = state.database()?;
    settings.save(&database)?;
    Ok(settings)
}
