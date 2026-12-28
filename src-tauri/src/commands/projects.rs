use crate::{
    error::Result,
    projects::{self, CreateProjectRequest, CreatedProject, ProjectTemplate},
};

#[tauri::command]
pub fn list_project_templates() -> Vec<ProjectTemplate> {
    projects::list_project_templates()
}

#[tauri::command]
pub fn create_project(request: CreateProjectRequest) -> Result<CreatedProject> {
    projects::create_project(&request)
}
