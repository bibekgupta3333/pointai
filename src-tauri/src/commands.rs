use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use serde::Serialize;
use tauri::Emitter;

use crate::context;
use crate::error::{AppError, codes};
use crate::paths::{home_dir, is_pointer_owned_path};
use crate::provider;
use crate::security;
use crate::session::{
    self, CaptureMode, CapturedContext, Message, MessageRole, Session, SessionStatus, generate_id,
    now_secs, to_summary,
};
use crate::settings::AppSettings;
use crate::storage::StorageLayout;

/// ── Legacy commands (kept for drawer.html fallback compat) ───────────

#[allow(dead_code)]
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

#[allow(dead_code)]
#[tauri::command]
pub fn read_file(path: String) -> String {
    if !is_pointer_owned_path(&path) {
        return String::new();
    }
    std::fs::read_to_string(&path).unwrap_or_default()
}

#[allow(dead_code)]
#[tauri::command]
pub fn get_home_dir() -> String {
    home_dir()
}

/// ── App init ─────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInit {
    pub version: String,
    pub storage_dir: String,
    pub available_providers: Vec<provider::ProviderInfo>,
    pub active_provider: String,
    pub settings: AppSettings,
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
    let providers = provider::detect_providers();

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

#[tauri::command]
pub fn start_session(
    context: CapturedContext,
    prompt: Option<String>,
) -> Result<session::SessionSummary, AppError> {
    let storage = StorageLayout::new();
    let settings = AppSettings::load(&storage)?;
    let now = now_secs();
    let id = generate_id();

    // Redact sensitive text from context using privacy settings
    let redacted_text = security::redact_context_text(&context.selected_text, &settings.privacy.redact_patterns);
    let mut context = context;
    context.selected_text = redacted_text;

    let mut messages = Vec::new();
    if let Some(ref p) = prompt {
        if !p.is_empty() {
            let redacted_prompt = security::redact_context_text(p, &settings.privacy.redact_patterns);
            messages.push(Message {
                role: MessageRole::User,
                content: redacted_prompt,
                timestamp: now,
            });
        }
    }

    let session = Session {
        id,
        mode: context.mode.clone(),
        provider: settings.active_provider,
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

/// ── Diagnostics ──────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostics {
    pub version: String,
    pub storage_root: String,
    pub available_providers: Vec<provider::ProviderInfo>,
    pub active_provider: String,
    pub last_session_id: Option<String>,
    pub last_session_status: Option<String>,
    pub last_session_message_count: Option<usize>,
    pub active_request_session: Option<String>,
    pub app_settings: AppSettings,
}

#[tauri::command]
pub fn get_diagnostics(
    state: tauri::State<'_, provider::ProviderState>,
) -> Result<Diagnostics, AppError> {
    let storage = StorageLayout::new();
    let settings = AppSettings::load(&storage)?;

    let last_session = session::load_last_session(&storage).ok();
    let last_session_id = last_session.as_ref().map(|s| s.id.clone());
    let last_session_status = last_session.as_ref().map(|s| format!("{:?}", s.status));
    let last_session_message_count = last_session.as_ref().map(|s| s.messages.len());

    Ok(Diagnostics {
        version: env!("CARGO_PKG_VERSION").to_string(),
        storage_root: storage.root().to_string_lossy().to_string(),
        available_providers: provider::detect_providers(),
        active_provider: settings.active_provider.clone(),
        last_session_id,
        last_session_status,
        last_session_message_count,
        active_request_session: state.active_session_id(),
        app_settings: settings,
    })
}

/// ── Provider commands ────────────────────────────────────────────────

#[tauri::command]
pub fn get_provider_status() -> Vec<provider::ProviderInfo> {
    provider::detect_providers()
}

#[tauri::command]
pub fn set_provider(provider_id: String) -> Result<(), AppError> {
    let storage = StorageLayout::new();
    let mut settings = AppSettings::load(&storage)?;
    settings.active_provider = provider_id;
    settings.save(&storage)
}

#[tauri::command]
pub fn cancel_provider(
    state: tauri::State<'_, provider::ProviderState>,
) -> Result<(), AppError> {
    state.cancel_current();
    Ok(())
}

#[tauri::command]
pub async fn send_message(
    app_handle: tauri::AppHandle,
    state: tauri::State<'_, provider::ProviderState>,
    session_id: String,
    message: String,
) -> Result<String, AppError> {
    let storage = StorageLayout::new();

    // Load session and append user message
    let mut session = session::load_session(&storage, &session_id)?;

    let now = now_secs();
    session.messages.push(Message {
        role: MessageRole::User,
        content: message.clone(),
        timestamp: now,
    });
    session.updated_at = now;
    session::save_session(&storage, &session)?;

    // Determine and validate the provider
    let provider_id = session.provider.clone();

    let providers = provider::detect_providers();
    let info = providers.iter().find(|p| p.id == provider_id);
    match info {
        Some(p) if p.available => {}
        _ => {
            return Err(AppError::new(codes::PROVIDER_NOT_FOUND)
                .message(format!("Provider '{}' is not available", provider_id))
                .suggest(vec!["Install the provider CLI", "Switch to a different provider"])
                .recoverable(true));
        }
    }

    let adapter = provider::get_adapter(&provider_id).ok_or_else(|| {
        AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("Provider '{}' has no adapter in this version", provider_id))
            .recoverable(true)
    })?;

    // Build prompt and spawn process
    let prompt = crate::prompt::build_prompt(&session);
    let mut cmd = adapter.build_command(&prompt);

    // Validate command against allowlist before spawning
    let cmd_str = cmd.get_program().to_string_lossy().to_string();
    if !crate::security::is_allowed_command(&cmd_str) {
        return Err(AppError::new("COMMAND_NOT_ALLOWED")
            .message(format!("Command '{}' is not in the provider allowlist", cmd_str))
            .recoverable(true));
    }

    let child = cmd.spawn().map_err(|e| {
        AppError::new(codes::PROVIDER_SPAWN_FAILED)
            .message(format!("Failed to start {}", provider_id))
            .debug(e.to_string())
            .recoverable(true)
    })?;

    // Register the active request
    let cancel_flag = Arc::new(AtomicBool::new(false));
    state.set_active(session_id.clone(), cancel_flag.clone());

    let result = provider::run_provider_with_events(
        child,
        cancel_flag,
        None,
        app_handle.clone(),
        session_id.clone(),
        &provider_id,
    );

    state.clear_active();

    match result {
        Ok(response) => {
            let trimmed = response.trim().to_string();
            let now = now_secs();
            session.status = SessionStatus::Complete;
            session.messages.push(Message {
                role: MessageRole::Assistant,
                content: trimmed.clone(),
                timestamp: now,
            });
            session.updated_at = now;
            session::save_session(&storage, &session)?;

            let _ = app_handle.emit(
                crate::events::EVENT_SESSION_UPDATED,
                &serde_json::json!({ "sessionId": session_id }),
            );

            Ok(trimmed)
        }
        Err(e) => Err(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_app_init_fields() {
        let storage = StorageLayout::new();
        let version = env!("CARGO_PKG_VERSION");
        assert!(!version.is_empty());
        assert!(storage.root().to_string_lossy().contains(".pointer"));
    }

    #[test]
    fn test_send_message_requires_known_provider() {
        let info = provider::get_adapter("opencode");
        assert!(info.is_some(), "opencode adapter should exist");

        let info = provider::get_adapter("codex");
        assert!(info.is_some(), "codex adapter should exist");

        let info = provider::get_adapter("nonexistent");
        assert!(info.is_none(), "unknown provider should return None");
    }
}
