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

// ── Legacy commands ──────────────────────────────────────────────

#[tauri::command]
pub fn check_mtime(path: String) -> u64 {
    if !is_pointer_owned_path(&path) { return 0; }
    std::fs::metadata(&path)
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|modified| modified.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
pub fn read_file(path: String) -> String {
    if !is_pointer_owned_path(&path) { return String::new(); }
    std::fs::read_to_string(&path).unwrap_or_default()
}

#[tauri::command]
pub fn get_home_dir() -> String { home_dir() }

// ── App init ─────────────────────────────────────────────────────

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
            .recoverable(true).debug(format!("{:?}", e))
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

// ── Session commands ─────────────────────────────────────────────

#[tauri::command]
pub fn start_session(
    context: CapturedContext,
    prompt: Option<String>,
) -> Result<session::SessionSummary, AppError> {
    let storage = StorageLayout::new();
    let settings = AppSettings::load(&storage)?;
    let now = now_secs();
    let id = generate_id();

    let redacted_text = security::redact_context_text(&context.selected_text, &settings.privacy.redact_patterns);
    let mut context = context;
    context.selected_text = redacted_text;

    let mut messages = Vec::new();
    if let Some(ref p) = prompt {
        if !p.is_empty() {
            messages.push(Message {
                role: self::MessageRole::User,
                content: security::redact_context_text(p, &settings.privacy.redact_patterns),
                timestamp: now,
            });
        }
    }

    let session = Session {
        id,
        mode: context.mode.clone(),
        provider: settings.active_provider,
        status: self::SessionStatus::Active,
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

// ── Context capture commands ─────────────────────────────────────

use crate::context::get_mouse_position;

#[tauri::command]
pub fn capture_context(mode: String) -> Result<CapturedContext, AppError> {
    let storage = StorageLayout::new();
    let capture_mode = match mode.as_str() {
        "text" => CaptureMode::Text,
        "region" => CaptureMode::Region,
        "clipboard" => CaptureMode::Clipboard,
        _ => return Err(AppError::new("INVALID_CAPTURE_MODE")
            .message("Mode must be one of: text, region, clipboard")
            .recoverable(true)),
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

// ── Diagnostics ──────────────────────────────────────────────────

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
    Ok(Diagnostics {
        version: env!("CARGO_PKG_VERSION").to_string(),
        storage_root: storage.root().to_string_lossy().to_string(),
        available_providers: provider::detect_providers(),
        active_provider: settings.active_provider.clone(),
        last_session_id: last_session.as_ref().map(|s| s.id.clone()),
        last_session_status: last_session.as_ref().map(|s| format!("{:?}", s.status)),
        last_session_message_count: last_session.as_ref().map(|s| s.messages.len()),
        active_request_session: state.active_session_id(),
        app_settings: settings,
    })
}

// ── Provider commands ────────────────────────────────────────────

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

    let mut session = session::load_session(&storage, &session_id)?;
    let now = now_secs();
    session.messages.push(Message {
        role: self::MessageRole::User,
        content: message.clone(),
        timestamp: now,
    });
    session.updated_at = now;
    session::save_session(&storage, &session)?;

    let provider_id = session.provider.clone();

    // Validate provider
    let providers = provider::detect_providers();
    let info = providers.iter().find(|p| p.id == provider_id);
    match info {
        Some(p) if p.available => {}
        _ => {
            return Err(AppError::new(codes::PROVIDER_NOT_FOUND)
                .message(format!("Provider '{}' is not available — check API key", provider_id))
                .suggest(vec!["Install the provider CLI", "Set an API key", "Switch to a different provider"])
                .recoverable(true));
        }
    }

    let adapter = provider::get_adapter(&provider_id).ok_or_else(|| {
        AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("Provider '{}' has no adapter in this version", provider_id))
            .recoverable(true)
    })?;

    let prompt = crate::prompt::build_prompt(&session);
    let settings = AppSettings::load(&storage)?;
    let model = provider::resolve_model(&provider_id, &settings.provider_models);

    let cancel_flag = Arc::new(AtomicBool::new(false));
    state.set_active(session_id.clone(), cancel_flag.clone());

    let result = match adapter.kind() {
        provider::ProviderKind::Cli => {
            let mut cmd = adapter.build_command(&prompt);
            let cmd_str = cmd.get_program().to_string_lossy().to_string();
            if !security::is_allowed_command(&cmd_str) {
                return Err(AppError::new("COMMAND_NOT_ALLOWED")
                    .message(format!("Command '{}' is not in the provider allowlist", cmd_str))
                    .recoverable(true));
            }
            let child = cmd.spawn().map_err(|e| {
                AppError::new(codes::PROVIDER_SPAWN_FAILED)
                    .message(format!("Failed to start {}", provider_id))
                    .debug(e.to_string()).recoverable(true)
            })?;
            provider::run_provider_with_events(
                child, cancel_flag, None, app_handle.clone(), session_id.clone(), &provider_id,
            )
        }
        provider::ProviderKind::HttpApi => {
            let creds = provider::credentials::CredentialsStore::new();
            let api_key = creds.get(&provider_id).ok_or_else(|| {
                AppError::new("CREDENTIAL_NOT_SET")
                    .message(format!("No API key configured for {}", provider_id))
                    .suggest(vec![
                        "Set an API key in Pointer settings",
                        &format!("Set the {} environment variable", match provider_id.as_str() {
                            "chatgpt" => "OPENAI_API_KEY",
                            "claude" => "ANTHROPIC_API_KEY",
                            "gemini" => "GEMINI_API_KEY",
                            _ => "API_KEY",
                        }),
                    ])
                    .recoverable(true)
            })?;

            if adapter.supports_agent_mode() {
                // Agent mode: use the agent loop with tools
                let started_at = std::time::Instant::now();
                let _ = app_handle.emit(
                    crate::events::EVENT_PROVIDER_START,
                    &provider::StartPayload {
                        session_id: session_id.clone(),
                        provider: provider_id.clone(),
                    },
                );

                let executor = crate::agent::executor::MiniExecutor;
                let agent_result = crate::agent::run_agent_loop(
                    &provider_id,
                    &api_key,
                    &model,
                    &prompt,
                    cancel_flag,
                    &executor,
                    &mut |chunk| {
                        let _ = app_handle.emit(
                            crate::events::EVENT_PROVIDER_CHUNK,
                            &provider::ChunkPayload {
                                session_id: session_id.clone(),
                                chunk: chunk.to_string(),
                            },
                        );
                    },
                );

                let elapsed = started_at.elapsed().as_secs_f64();
                match &agent_result {
                    Ok(output) => {
                        let _ = app_handle.emit(
                            crate::events::EVENT_PROVIDER_DONE,
                            &provider::DonePayload {
                                session_id: session_id.clone(),
                                full_text: output.clone(),
                                elapsed_secs: elapsed,
                            },
                        );
                    }
                    Err(err) => {
                        let _ = app_handle.emit(
                            crate::events::EVENT_PROVIDER_ERROR,
                            &provider::ErrorPayload {
                                session_id: session_id.clone(),
                                error: err.code.clone(),
                                message: err.message.clone(),
                            },
                        );
                    }
                }
                agent_result
            } else {
                // Simple chat mode (no tools)
                let request = adapter.build_chat_request(&prompt, &model, &api_key);
                provider::run_api_provider_with_events(
                    request, cancel_flag, None, app_handle.clone(), session_id.clone(), &provider_id,
                )
            }
        }
    };

    state.clear_active();

    match result {
        Ok(response) => {
            let trimmed = response.trim().to_string();
            let now = now_secs();
            session.status = self::SessionStatus::Complete;
            session.messages.push(Message {
                role: self::MessageRole::Assistant,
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

// ── Credential commands ─────────────────────────────────────────

#[tauri::command]
pub fn get_credential_status(provider_id: String) -> provider::CredentialStatus {
    let creds = provider::credentials::CredentialsStore::new();
    creds.status(&provider_id)
}

#[tauri::command]
pub fn set_credential(provider_id: String, key: String) -> Result<(), AppError> {
    let creds = provider::credentials::CredentialsStore::new();
    creds.set(&provider_id, &key).map_err(|e| {
        AppError::new("CREDENTIAL_SAVE_FAILED")
            .message("Failed to save API key")
            .debug(e)
            .recoverable(true)
    })
}

#[tauri::command]
pub fn delete_credential(provider_id: String) -> Result<(), AppError> {
    let creds = provider::credentials::CredentialsStore::new();
    creds.delete(&provider_id).map_err(|e| {
        AppError::new("CREDENTIAL_DELETE_FAILED")
            .message("Failed to delete API key")
            .debug(e)
            .recoverable(true)
    })
}

#[tauri::command]
pub fn get_masked_credential(provider_id: String) -> Option<String> {
    let creds = provider::credentials::CredentialsStore::new();
    creds.masked_key(&provider_id)
}

// ── System commands ─────────────────────────────────────────────

#[tauri::command]
pub fn open_system_settings(pane: String) -> Result<(), AppError> {
    let url = match pane.as_str() {
        "accessibility" => "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
        "security" => "x-apple.systempreferences:com.apple.preference.security",
        _ => "x-apple.systempreferences:com.apple.preference.security",
    };
    std::process::Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|e| {
            AppError::new("OPEN_SETTINGS_FAILED")
                .message("Could not open System Settings")
                .debug(e.to_string())
        })?;
    Ok(())
}

// ── Model commands ──────────────────────────────────────────────

#[tauri::command]
pub fn get_provider_models(provider_id: String) -> Result<Vec<provider::ModelInfo>, AppError> {
    let adapter = provider::get_adapter(&provider_id).ok_or_else(|| {
        AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("Unknown provider: {}", provider_id))
            .recoverable(true)
    })?;
    Ok(adapter.available_models().to_vec())
}

#[tauri::command]
pub fn set_model(provider_id: String, model_id: String) -> Result<(), AppError> {
    let storage = StorageLayout::new();
    let mut settings = AppSettings::load(&storage)?;
    settings.provider_models.insert(provider_id, model_id);
    settings.save(&storage)
}

#[tauri::command]
pub fn ping_provider(provider_id: String) -> Result<bool, AppError> {
    let adapter = provider::get_adapter(&provider_id).ok_or_else(|| {
        AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("Unknown provider: {}", provider_id))
            .recoverable(true)
    })?;

    if adapter.kind() == provider::ProviderKind::Cli {
        // CLI providers: check binary exists
        Ok(provider::detect_providers()
            .iter()
            .find(|p| p.id == provider_id)
            .map(|p| p.available)
            .unwrap_or(false))
    } else {
        // HTTP providers: make a lightweight API call
        let creds = provider::credentials::CredentialsStore::new();
        let api_key = match creds.get(&provider_id) {
            Some(k) => k,
            None => return Ok(false),
        };
        let request = adapter.build_chat_request("ping", adapter.default_model(), &api_key);

        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .map_err(|e| AppError::new("HTTP_CLIENT_ERROR").debug(e.to_string()))?;

        let mut req = client.post(&request.url);
        for (name, value) in &request.headers {
            req = req.header(name.as_str(), value.as_str());
        }
        req = req.body(serde_json::to_string(&request.body).unwrap_or_default());

        let response = req.send();
        Ok(response.is_ok() && response.unwrap().status().is_success())
    }
}

// ── Tests ────────────────────────────────────────────────────────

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
        for id in &["opencode", "codex", "chatgpt", "claude", "gemini"] {
            assert!(provider::get_adapter(id).is_some(), "{} adapter should exist", id);
        }
        assert!(provider::get_adapter("nonexistent").is_none());
    }

    #[test]
    fn test_provider_kind_matches() {
        let adapters = vec![("opencode", provider::ProviderKind::Cli)];
        for (id, expected_kind) in adapters {
            let adapter = provider::get_adapter(id).unwrap();
            assert_eq!(adapter.kind(), expected_kind, "{} should be {:?}", id, expected_kind);
        }
    }
}
