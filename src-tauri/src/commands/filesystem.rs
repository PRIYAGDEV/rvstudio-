use std::path::PathBuf;

use tauri::State;

use crate::{
    app::{AppState, Workspace, WorkspaceKind},
    error::{AppError, Result},
    filesystem::{self, FileDocument, FileEntry},
};

#[tauri::command]
pub fn open_folder(state: State<'_, AppState>, path: String) -> Result<Workspace> {
    let root = dunce::canonicalize(PathBuf::from(path))?;
    if !root.is_dir() {
        return Err(AppError::invalid("The selected workspace is not a folder."));
    }
    let name = root
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .ok_or_else(|| AppError::invalid("The selected folder has no name."))?;
    let workspace = Workspace {
        name,
        root,
        kind: WorkspaceKind::Folder,
        solution_path: None,
    };
    state.set_workspace(workspace.clone())?;
    Ok(workspace)
}

#[tauri::command]
pub fn list_directory(state: State<'_, AppState>, path: String) -> Result<Vec<FileEntry>> {
    let workspace = state.workspace()?;
    filesystem::list_directory(&workspace.root, &path)
}

#[tauri::command]
pub fn read_file(state: State<'_, AppState>, path: String) -> Result<FileDocument> {
    let workspace = state.workspace()?;
    filesystem::read_file(&workspace.root, &path)
}

#[tauri::command]
pub fn write_file(
    state: State<'_, AppState>,
    path: String,
    content: String,
) -> Result<FileDocument> {
    let workspace = state.workspace()?;
    filesystem::write_file(&workspace.root, &path, &content)
}

#[tauri::command]
pub fn create_file(
    state: State<'_, AppState>,
    path: String,
    content: String,
) -> Result<FileDocument> {
    let workspace = state.workspace()?;
    filesystem::create_file(&workspace.root, &path, &content)
}

#[tauri::command]
pub fn create_folder(state: State<'_, AppState>, path: String) -> Result<FileEntry> {
    let workspace = state.workspace()?;
    filesystem::create_folder(&workspace.root, &path)
}

#[tauri::command]
pub fn rename_path(
    state: State<'_, AppState>,
    path: String,
    new_name: String,
) -> Result<FileEntry> {
    let workspace = state.workspace()?;
    filesystem::rename_path(&workspace.root, &path, &new_name)
}

#[tauri::command]
pub fn delete_path(state: State<'_, AppState>, path: String) -> Result<()> {
    let workspace = state.workspace()?;
    filesystem::delete_path(&workspace.root, &path)
}

#[tauri::command]
pub fn search_files(state: State<'_, AppState>, query: String) -> Result<Vec<FileEntry>> {
    let workspace = state.workspace()?;
    filesystem::search_files(&workspace.root, &query, 200)
}
