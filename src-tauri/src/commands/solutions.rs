use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::State;

use crate::{
    app::{AppState, Workspace, WorkspaceKind},
    error::{AppError, Result},
    solutions::{self, Solution},
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenedSolution {
    pub workspace: Workspace,
    pub solution: Solution,
}

#[tauri::command]
pub fn open_solution(state: State<'_, AppState>, path: String) -> Result<OpenedSolution> {
    let solution = solutions::parse_solution(&PathBuf::from(path))?;
    let root = solution
        .path
        .parent()
        .map(Path::to_path_buf)
        .ok_or_else(|| AppError::invalid("The solution has no parent folder."))?;
    let workspace = Workspace {
        name: solution.name.clone(),
        root,
        kind: WorkspaceKind::Solution,
        solution_path: Some(solution.path.clone()),
    };
    state.set_workspace(workspace.clone())?;
    Ok(OpenedSolution {
        workspace,
        solution,
    })
}

#[tauri::command]
pub fn read_solution(state: State<'_, AppState>) -> Result<Solution> {
    let workspace = state.workspace()?;
    let path = workspace
        .solution_path
        .ok_or_else(|| AppError::invalid("The open workspace is not a solution."))?;
    solutions::parse_solution(&path)
}
