use serde::Serialize;

use crate::context;
use crate::error::{AppError, codes};
use crate::paths::{home_dir, is_pointer_owned_path};
use crate::security;
use crate::session::{self, CaptureMode, CapturedContext, Message, MessageRole, Session, SessionStatus, generate_id, now_secs, to_summary};
use crate::settings::AppSettings;
use crate::storage::StorageLayout;

/// ── Legacy commands (keep during migration) ──────────────────────────

#[tauri::command]
pub fn check_mtime(path: String) -> u64 {
    if !is_pointer_owned_path(&path) {
        return 0;
    }
    std::fs::metadata(&path)
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|modified| modified.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn read_file(path: String) -> String {
    if !is_pointer_owned_path(&path) {
        return String::new();
    }
    std::fs::read_to_string(&path).unwrap_or_default()
}

#[tauri::command]
pub fn get_home_dir() -> String {
    home_dir()
}

/// ── New commands ────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub id: String,
    pub label: String,
    pub available: bool,
    pub path: String,
    pub supports_images: bool,
    pub supports_session: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInit {
    pub version: String,
    pub storage_dir: String,
    pub available_providers: Vec<ProviderInfo>,
    pub active_provider: String,
    pub settings: AppSettings,
}

fn detect_providers() -> Vec<ProviderInfo> {
    let candidates = [
        ("opencode", "opencode", false, false),
        ("codex", "codex", false, false),
        ("claude", "claude", false, true),
    ];

    candidates
        .iter()
        .filter_map(|(id, cmd, supports_images, supports_session)| {
            let output = std::process::Command::new("which")
                .arg(cmd)
                .output()
                .ok()?;
            if output.status.success() {
                let path = String::from_utf8_lossy(&output.stdout).trim().to_string();
                Some(ProviderInfo {
                    id: id.to_string(),
                    label: id.to_string(),
                    available: true,
                    path,
                    supports_images: *supports_images,
                    supports_session: *supports_session,
                })
            } else {
                None
            }
        })
        .collect()
}

#[tauri::command]
pub fn initialize_app() -> Result<AppInit, AppError> {
    let storage = StorageLayout::new();

    storage.ensure_dirs().map_err(|e| {
        AppError::new(codes::STORAGE_SETUP_FAILED)
            .message("Could not create Pointer storage directories")
            .recoverable(true)
            .debug(format!("{:?}", e))
    })?;

    let settings = AppSettings::load(&storage)?;
    let providers = detect_providers();

    Ok(AppInit {
        version: env!("CARGO_PKG_VERSION").to_string(),
        storage_dir: storage.root().to_string_lossy().to_string(),
        available_providers: providers,
        active_provider: settings.active_provider.clone(),
        settings,
    })
}

#[tauri::command]
pub fn redact_text(text: String, patterns: Vec<String>) -> String {
    security::redact_sensitive(&text, &patterns)
}

/// ── Session commands ────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionAck {
    pub session_id: String,
    pub message_count: usize,
}

#[tauri::command]
pub fn start_session(context: CapturedContext, prompt: Option<String>) -> Result<session::SessionSummary, AppError> {
    let storage = StorageLayout::new();
    let now = now_secs();
    let id = generate_id();

    let mut messages = Vec::new();
    if let Some(ref p) = prompt {
        if !p.is_empty() {
            messages.push(Message {
                role: MessageRole::User,
                content: p.clone(),
                timestamp: now,
            });
        }
    }

    let session = Session {
        id,
        mode: context.mode.clone(),
        provider: "opencode".to_string(),
        status: SessionStatus::Active,
        context,
        messages,
        created_at: now,
        updated_at: now,
    };

    session::save_session(&storage, &session)?;
    Ok(to_summary(&session))
}

#[tauri::command]
pub fn replay_last_session() -> Result<Session, AppError> {
    let storage = StorageLayout::new();
    session::load_last_session(&storage)
}

#[tauri::command]
pub fn list_sessions(limit: Option<u32>) -> Result<Vec<session::SessionSummary>, AppError> {
    let storage = StorageLayout::new();
    session::list_sessions(&storage, limit.map(|l| l as usize))
}

#[tauri::command]
pub fn clear_history(scope: String) -> Result<(), AppError> {
    let storage = StorageLayout::new();
    session::clear_history(&storage, &scope)
}

/// ── Context capture commands ─────────────────────────────────────────

use crate::context::get_mouse_position;

#[tauri::command]
pub fn capture_context(mode: String) -> Result<CapturedContext, AppError> {
    let storage = StorageLayout::new();
    let capture_mode = match mode.as_str() {
        "text" => CaptureMode::Text,
        "region" => CaptureMode::Region,
        "clipboard" => CaptureMode::Clipboard,
        _ => {
            return Err(AppError::new("INVALID_CAPTURE_MODE")
                .message("Mode must be one of: text, region, clipboard")
                .recoverable(true))
        }
    };
    context::capture_context(&storage, capture_mode)
}

#[tauri::command]
pub fn capture_region(sound: Option<bool>) -> Result<String, AppError> {
    let storage = StorageLayout::new();
    context::capture_region(&storage, sound.unwrap_or(false))
}

#[tauri::command]
pub fn get_cursor_position_cmd() -> Result<(f64, f64), AppError> {
    Ok(get_mouse_position())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detect_providers() {
        let providers = detect_providers();
        assert!(!providers.is_empty(), "at least one provider should be found");
        for p in &providers {
            assert!(p.available);
            assert!(!p.path.is_empty());
        }
    }

    #[test]
    fn test_app_init_fields() {
        let storage = StorageLayout::new();
        let version = env!("CARGO_PKG_VERSION");
        assert!(!version.is_empty());
        assert!(storage.root().to_string_lossy().contains(".pointer"));
    }
}
