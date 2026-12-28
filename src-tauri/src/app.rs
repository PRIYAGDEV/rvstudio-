use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Mutex, MutexGuard},
};

use serde::{Deserialize, Serialize};
use tokio::sync::mpsc::UnboundedSender;

use crate::{
    database::Database,
    debugger::DebugCommand,
    error::{AppError, Result},
    settings::Settings,
    terminal::TerminalHandle,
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
    build_processes: Mutex<HashMap<String, u32>>,
    debug_sessions: Mutex<HashMap<String, UnboundedSender<DebugCommand>>>,
    terminal_sessions: Mutex<HashMap<String, TerminalHandle>>,
}

impl AppState {
    pub fn new(database: Database) -> Self {
        Self {
            database: Mutex::new(database),
            workspace: Mutex::new(None),
            build_processes: Mutex::new(HashMap::new()),
            debug_sessions: Mutex::new(HashMap::new()),
            terminal_sessions: Mutex::new(HashMap::new()),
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

    pub fn register_build_process(&self, session_id: String, pid: u32) -> Result<()> {
        self.build_processes
            .lock()
            .map_err(|_| AppError::internal("The build process lock is unavailable."))?
            .insert(session_id, pid);
        Ok(())
    }

    pub fn remove_build_process(&self, session_id: &str) -> Result<()> {
        self.build_processes
            .lock()
            .map_err(|_| AppError::internal("The build process lock is unavailable."))?
            .remove(session_id);
        Ok(())
    }

    pub fn build_process(&self, session_id: &str) -> Result<u32> {
        self.build_processes
            .lock()
            .map_err(|_| AppError::internal("The build process lock is unavailable."))?
            .get(session_id)
            .copied()
            .ok_or_else(|| AppError::invalid("The build is no longer running."))
    }

    pub fn register_debug_session(
        &self,
        session_id: String,
        sender: UnboundedSender<DebugCommand>,
    ) -> Result<()> {
        self.debug_sessions
            .lock()
            .map_err(|_| AppError::internal("The debug session lock is unavailable."))?
            .insert(session_id, sender);
        Ok(())
    }

    pub fn remove_debug_session(
        &self,
        session_id: &str,
    ) -> Result<Option<UnboundedSender<DebugCommand>>> {
        Ok(self
            .debug_sessions
            .lock()
            .map_err(|_| AppError::internal("The debug session lock is unavailable."))?
            .remove(session_id))
    }

    pub fn debug_sender(&self, session_id: &str) -> Result<UnboundedSender<DebugCommand>> {
        self.debug_sessions
            .lock()
            .map_err(|_| AppError::internal("The debug session lock is unavailable."))?
            .get(session_id)
            .cloned()
            .ok_or_else(|| AppError::invalid("The debug session is no longer running."))
    }

    pub fn register_terminal(&self, session_id: String, handle: TerminalHandle) -> Result<()> {
        self.terminal_sessions
            .lock()
            .map_err(|_| AppError::internal("The terminal session lock is unavailable."))?
            .insert(session_id, handle);
        Ok(())
    }

    pub fn remove_terminal(&self, session_id: &str) -> Result<Option<TerminalHandle>> {
        Ok(self
            .terminal_sessions
            .lock()
            .map_err(|_| AppError::internal("The terminal session lock is unavailable."))?
            .remove(session_id))
    }

    pub fn terminal(&self, session_id: &str) -> Result<TerminalHandle> {
        self.terminal_sessions
            .lock()
            .map_err(|_| AppError::internal("The terminal session lock is unavailable."))?
            .get(session_id)
            .cloned()
            .ok_or_else(|| AppError::invalid("The terminal is no longer running."))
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
