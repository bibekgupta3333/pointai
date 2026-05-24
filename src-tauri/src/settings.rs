use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, codes};
use crate::storage::StorageLayout;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TriggerMode {
    Hotkey,
    MouseWiggle,
    RightClickHold,
    Any,
}

impl Default for TriggerMode {
    fn default() -> Self {
        Self::Hotkey
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub active_provider: String,
    pub dock: DockMode,
    pub theme: Theme,
    pub privacy: PrivacySettings,
    pub window_x: Option<f64>,
    pub window_y: Option<f64>,
    pub mini_mode: bool,
    #[serde(default)]
    pub provider_models: HashMap<String, String>,
    #[serde(default)]
    pub bot_x: Option<f64>,
    #[serde(default)]
    pub bot_y: Option<f64>,
    #[serde(default)]
    pub setup_completed: bool,
    #[serde(default)]
    pub trigger_mode: TriggerMode,
    #[serde(default = "default_wiggle_sensitivity")]
    pub wiggle_sensitivity: u32,
    #[serde(default = "default_right_click_delay")]
    pub right_click_delay_ms: u32,
}

fn default_wiggle_sensitivity() -> u32 { 3 }
fn default_right_click_delay() -> u32 { 250 }

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            active_provider: "opencode".to_string(),
            dock: DockMode::Cursor,
            theme: Theme::Dark,
            privacy: PrivacySettings::default(),
            window_x: None,
            window_y: None,
            mini_mode: false,
            provider_models: HashMap::new(),
            bot_x: None,
            bot_y: None,
            setup_completed: false,
            trigger_mode: TriggerMode::default(),
            wiggle_sensitivity: default_wiggle_sensitivity(),
            right_click_delay_ms: default_right_click_delay(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DockMode {
    Cursor,
    Left,
    Right,
    Floating,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Theme {
    Dark,
    Light,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PrivacySettings {
    pub log_captures: bool,
    pub redact_patterns: Vec<String>,
    pub block_apps: Vec<String>,
}

impl Default for PrivacySettings {
    fn default() -> Self {
        Self {
            log_captures: true,
            redact_patterns: vec![
                "API_KEY".to_string(),
                "SECRET".to_string(),
                "PASSWORD".to_string(),
                "TOKEN".to_string(),
            ],
            block_apps: vec![],
        }
    }
}

impl AppSettings {
    pub fn load(storage: &StorageLayout) -> Result<Self, AppError> {
        let path = storage.settings();
        if !path.exists() {
            let settings = Self::default();
            eprintln!("[pointer] settings: load -> no file, creating defaults (active={})", settings.active_provider);
            settings.save(storage)?;
            return Ok(settings);
        }
        let content = std::fs::read_to_string(&path).map_err(|e| {
            AppError::new(codes::SETTINGS_LOAD_FAILED)
                .message("Failed to read settings file")
                .recoverable(true)
                .debug(format!("read {:?}: {}", path, e))
        })?;
        match serde_json::from_str::<Self>(&content) {
            Ok(s) => {
                eprintln!("[pointer] settings: load -> active={}, dock={:?}", s.active_provider, s.dock);
                Ok(s)
            }
            Err(_) => {
                eprintln!("[pointer] settings: load -> corrupted, resetting to defaults");
                let settings = Self::default();
                settings.save(storage)?;
                Ok(settings)
            }
        }
    }

    pub fn save(&self, storage: &StorageLayout) -> Result<(), AppError> {
        let path = storage.settings();
        let content = serde_json::to_string_pretty(self).map_err(|e| {
            AppError::new("SETTINGS_SERIALIZE_FAILED")
                .message("Failed to serialize settings")
                .debug(e.to_string())
        })?;
        std::fs::write(&path, content).map_err(|e| {
            AppError::new(codes::SETTINGS_SAVE_FAILED)
                .message("Failed to write settings file")
                .recoverable(true)
                .debug(format!("write {:?}: {}", path, e))
        })?;
        eprintln!("[pointer] settings: saved to {:?}", path);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    static SETTINGS_TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn test_storage() -> (StorageLayout, PathBuf) {
        let seq = SETTINGS_TEST_SEQ.fetch_add(1, Ordering::SeqCst);
        let tmp = std::env::temp_dir()
            .join(format!("pointer-settings-test-{}-{}", std::process::id(), seq));
        let _ = fs::remove_dir_all(&tmp);
        let storage = StorageLayout::with_root(tmp.clone());
        storage.ensure_dirs().unwrap();
        (storage, tmp)
    }

    #[test]
    fn test_settings_defaults() {
        let settings = AppSettings::default();
        assert_eq!(settings.active_provider, "opencode");
        assert!(matches!(settings.dock, DockMode::Cursor));
        assert!(matches!(settings.theme, Theme::Dark));
        assert!(!settings.mini_mode);
        assert!(settings.window_x.is_none());
        assert!(settings.window_y.is_none());
    }

    #[test]
    fn test_settings_roundtrip() {
        let (storage, tmp) = test_storage();

        let original = AppSettings::default();
        original.save(&storage).unwrap();

        let loaded = AppSettings::load(&storage).unwrap();
        assert_eq!(loaded.active_provider, original.active_provider);

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_settings_creates_default_on_missing() {
        let (storage, tmp) = test_storage();
        let settings_path = storage.settings();
        let _ = fs::remove_file(&settings_path);

        let loaded = AppSettings::load(&storage).unwrap();
        assert_eq!(loaded.active_provider, "opencode");
        assert!(settings_path.exists());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_settings_recovers_corrupt() {
        let (storage, tmp) = test_storage();
        fs::write(&storage.settings(), "not valid json").unwrap();

        let loaded = AppSettings::load(&storage).unwrap();
        assert_eq!(loaded.active_provider, "opencode");

        let _ = fs::remove_dir_all(&tmp);
    }
}
