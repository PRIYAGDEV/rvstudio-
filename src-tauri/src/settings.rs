use serde::{Deserialize, Serialize};

use crate::{database::Database, error::Result};

#[derive(Debug, Clone, Copy, Default, Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    Dark,
    Light,
    Blue,
}

#[derive(Debug, Clone, Deserialize, Serialize, PartialEq)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub theme: Theme,
    pub font_family: String,
    pub font_size: u16,
    pub tab_size: u8,
    pub word_wrap: bool,
    pub autosave: bool,
    pub restore_workspace: bool,
    pub terminal_shell: String,
    pub solution_explorer_visible: bool,
    pub bottom_panel_visible: bool,
    pub right_panel_width: u16,
    pub bottom_panel_height: u16,
    pub build_configuration: String,
    pub startup_project: String,
    pub debug_adapter_path: String,
    pub debug_adapter_args: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            theme: Theme::Dark,
            font_family: "Cascadia Code".to_string(),
            font_size: 14,
            tab_size: 4,
            word_wrap: true,
            autosave: false,
            restore_workspace: true,
            terminal_shell: "PowerShell".to_string(),
            solution_explorer_visible: true,
            bottom_panel_visible: true,
            right_panel_width: 320,
            bottom_panel_height: 220,
            build_configuration: "Debug".to_string(),
            startup_project: String::new(),
            debug_adapter_path: String::new(),
            debug_adapter_args: String::new(),
        }
    }
}

impl Settings {
    pub fn load(database: &Database) -> Result<Self> {
        database
            .get_setting("settings")?
            .map(|value| serde_json::from_str(&value).map_err(Into::into))
            .unwrap_or_else(|| Ok(Self::default()))
    }

    pub fn save(&self, database: &Database) -> Result<()> {
        database.set_setting("settings", &serde_json::to_string(self)?)
    }
}

#[cfg(test)]
mod tests {
    use crate::database::Database;

    use super::{Settings, Theme};

    #[test]
    fn defaults_and_persistence_work() {
        let database = Database::in_memory().unwrap();
        assert_eq!(Settings::load(&database).unwrap(), Settings::default());
        let mut settings = Settings::default();
        settings.theme = Theme::Blue;
        settings.font_size = 16;
        settings.save(&database).unwrap();
        assert_eq!(Settings::load(&database).unwrap(), settings);
    }
}
