use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard},
};

use serde::{Deserialize, Serialize};

use crate::{
    database::Database,
    error::{AppError, Result},
    settings::Settings,
};

#[derive(Debug, Clone, Copy, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum WorkspaceKind {
    Solution,
    Project,
    Folder,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Workspace {
    pub name: String,
    pub root: PathBuf,
    pub kind: WorkspaceKind,
    pub solution_path: Option<PathBuf>,
}

pub struct AppState {
    database: Mutex<Database>,
    workspace: Mutex<Option<Workspace>>,
}

impl AppState {
    pub fn new(database: Database) -> Self {
        Self {
            database: Mutex::new(database),
            workspace: Mutex::new(None),
        }
    }

    pub fn database(&self) -> Result<MutexGuard<'_, Database>> {
        self.database
            .lock()
            .map_err(|_| AppError::internal("The settings database lock is unavailable."))
    }

    pub fn workspace(&self) -> Result<Workspace> {
        self.workspace
            .lock()
            .map_err(|_| AppError::internal("The workspace lock is unavailable."))?
            .clone()
            .ok_or_else(|| AppError::invalid("Open a folder, project, or solution first."))
    }

    pub fn set_workspace(&self, workspace: Workspace) -> Result<()> {
        self.database()?
            .set_setting("workspace", &serde_json::to_string(&workspace)?)?;
        *self
            .workspace
            .lock()
            .map_err(|_| AppError::internal("The workspace lock is unavailable."))? =
            Some(workspace);
        Ok(())
    }

    pub fn restore_workspace(&self) -> Result<()> {
        let database = self.database()?;
        if !Settings::load(&database)?.restore_workspace {
            return Ok(());
        }
        let restored = database
            .get_setting("workspace")?
            .map(|value| serde_json::from_str::<Workspace>(&value))
            .transpose()?;
        drop(database);
        if let Some(workspace) = restored.filter(|workspace| workspace.root.is_dir()) {
            *self
                .workspace
                .lock()
                .map_err(|_| AppError::internal("The workspace lock is unavailable."))? =
                Some(workspace);
        }
        Ok(())
    }
}
