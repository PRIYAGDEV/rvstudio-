#![cfg_attr(not(feature = "desktop"), allow(dead_code))]

mod app;
mod build;
#[cfg(feature = "desktop")]
mod commands;
mod database;
mod debugger;
mod error;
mod filesystem;
mod projects;
mod settings;
mod solutions;
mod terminal;

#[cfg(feature = "desktop")]
use tauri::Manager;

#[cfg(feature = "desktop")]
use crate::{app::AppState, database::Database, error::AppError};

#[cfg(feature = "desktop")]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_directory = app
                .path()
                .app_data_dir()
                .map_err(|error| AppError::internal(error.to_string()))?;
            let database = Database::open(&data_directory.join("msv.db"))?;
            let state = AppState::new(database);
            state.restore_workspace()?;
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::current_workspace,
            commands::build::start_build,
            commands::build::cancel_build,
            commands::debugger::start_debug,
            commands::debugger::debug_request,
            commands::debugger::stop_debug,
            commands::filesystem::open_folder,
            commands::filesystem::list_directory,
            commands::filesystem::read_file,
            commands::filesystem::write_file,
            commands::filesystem::create_file,
            commands::filesystem::create_folder,
            commands::filesystem::rename_path,
            commands::filesystem::delete_path,
            commands::filesystem::search_files,
            commands::projects::list_project_templates,
            commands::projects::create_project,
            commands::solutions::open_solution,
            commands::solutions::read_solution,
            commands::settings::get_settings,
            commands::settings::update_settings,
            commands::terminal::start_terminal,
            commands::terminal::write_terminal,
            commands::terminal::resize_terminal,
            commands::terminal::close_terminal,
        ])
        .run(tauri::generate_context!())
        .expect("error while running My Visual Studio");
}
