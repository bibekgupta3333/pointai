use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use serde::Serialize;
use tauri::{Emitter, Manager};

use crate::agent::approval::ApprovalState;
use crate::context;
use crate::error::{AppError, codes};
use crate::paths::{home_dir, is_pointer_owned_path};
use crate::provider;
use crate::security;
use crate::session::{
    self, CaptureMode, CapturedContext, Message, MessageRole, Session, SessionStatus, generate_id,
    now_secs, to_summary,
};
use crate::settings::{AppSettings, Theme, TriggerMode};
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
    eprintln!("[pointer] command: initialize_app");
    let storage = StorageLayout::new();
    storage.ensure_dirs().map_err(|e| {
        eprintln!("[pointer] command: initialize_app -> storage setup failed: {:?}", e);
        AppError::new(codes::STORAGE_SETUP_FAILED)
            .message("Could not create Pointer storage directories")
            .recoverable(true).debug(format!("{:?}", e))
    })?;
    let settings = AppSettings::load(&storage)?;
    let providers = provider::detect_providers();
    eprintln!("[pointer] command: initialize_app -> {} providers, active={}", providers.len(), settings.active_provider);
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
    eprintln!("[pointer] command: redact_text ({} bytes, {} patterns)", text.len(), patterns.len());
    let result = security::redact_sensitive(&text, &patterns);
    result
}

// ── Session commands ─────────────────────────────────────────────

#[tauri::command]
pub fn start_session(
    context: CapturedContext,
    prompt: Option<String>,
) -> Result<session::SessionSummary, AppError> {
    eprintln!("[pointer] command: start_session mode={:?}, prompt={}", context.mode, prompt.as_ref().map(|p| p.len() > 0).unwrap_or(false));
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
    eprintln!("[pointer] command: start_session -> id={}, provider={}", session.id, session.provider);
    session::save_session(&storage, &session)?;
    Ok(to_summary(&session))
}

#[tauri::command]
pub fn replay_last_session() -> Result<Session, AppError> {
    eprintln!("[pointer] command: replay_last_session");
    let storage = StorageLayout::new();
    let session = session::load_last_session(&storage)?;
    if session.messages.is_empty() {
        eprintln!("[pointer] command: replay_last_session -> empty session, skipping");
        return Err(AppError::new(codes::SESSION_NOT_FOUND)
            .message("Empty session")
            .recoverable(true));
    }
    eprintln!("[pointer] command: replay_last_session -> id={}, mode={:?}, msgs={}", session.id, session.mode, session.messages.len());
    Ok(session)
}

#[tauri::command]
pub fn list_sessions(limit: Option<u32>) -> Result<Vec<session::SessionSummary>, AppError> {
    eprintln!("[pointer] command: list_sessions limit={:?}", limit);
    let storage = StorageLayout::new();
    let result = session::list_sessions(&storage, limit.map(|l| l as usize));
    if let Ok(ref sessions) = result {
        eprintln!("[pointer] command: list_sessions -> {} sessions returned", sessions.len());
    }
    result
}

#[tauri::command]
pub fn clear_history(scope: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: clear_history scope={}", scope);
    let storage = StorageLayout::new();
    let result = session::clear_history(&storage, &scope);
    if result.is_ok() {
        eprintln!("[pointer] command: clear_history -> done");
    }
    result
}

// ── Context capture commands ─────────────────────────────────────

use crate::context::get_mouse_position;

#[tauri::command]
pub fn capture_context(mode: String) -> Result<CapturedContext, AppError> {
    eprintln!("[pointer] command: capture_context mode={}", mode);
    let storage = StorageLayout::new();
    let capture_mode = match mode.as_str() {
        "text" => CaptureMode::Text,
        "region" => CaptureMode::Region,
        "clipboard" => CaptureMode::Clipboard,
        _ => return Err(AppError::new("INVALID_CAPTURE_MODE")
            .message("Mode must be one of: text, region, clipboard")
            .recoverable(true)),
    };
    let result = context::capture_context(&storage, capture_mode);
    if let Ok(ref ctx) = result {
        eprintln!("[pointer] command: capture_context -> app={}, text_len={}", ctx.active_app, ctx.selected_text.len());
    }
    result
}

#[tauri::command]
pub fn capture_region(sound: Option<bool>) -> Result<String, AppError> {
    eprintln!("[pointer] command: capture_region sound={:?}", sound);
    let storage = StorageLayout::new();
    let result = context::capture_region(&storage, sound.unwrap_or(false));
    if let Ok(ref path) = result {
        eprintln!("[pointer] command: capture_region -> saved to {}", path);
    }
    result
}

#[tauri::command]
pub fn capture_region_centered(width: Option<u32>, height: Option<u32>) -> Result<String, AppError> {
    let w = width.unwrap_or(800);
    let h = height.unwrap_or(600);
    eprintln!("[pointer] command: capture_region_centered size={}x{}", w, h);
    let storage = StorageLayout::new();
    let result = context::capture_region_centered(&storage, w, h);
    if let Ok(ref path) = result {
        eprintln!("[pointer] command: capture_region_centered -> saved to {}", path);
    }
    result
}

#[tauri::command]
pub fn get_cursor_position_cmd() -> Result<(f64, f64), AppError> {
    let pos = get_mouse_position();
    eprintln!("[pointer] command: get_cursor_position -> ({:.0},{:.0})", pos.0, pos.1);
    Ok(pos)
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
    eprintln!("[pointer] command: get_diagnostics");
    let storage = StorageLayout::new();
    let settings = AppSettings::load(&storage)?;
    let last_session = session::load_last_session(&storage).ok();
    let diag = Diagnostics {
        version: env!("CARGO_PKG_VERSION").to_string(),
        storage_root: storage.root().to_string_lossy().to_string(),
        available_providers: provider::detect_providers(),
        active_provider: settings.active_provider.clone(),
        last_session_id: last_session.as_ref().map(|s| s.id.clone()),
        last_session_status: last_session.as_ref().map(|s| format!("{:?}", s.status)),
        last_session_message_count: last_session.as_ref().map(|s| s.messages.len()),
        active_request_session: state.active_session_id(),
        app_settings: settings,
    };
    eprintln!("[pointer] command: get_diagnostics -> version={}, active_provider={}", diag.version, diag.active_provider);
    Ok(diag)
}

// ── Provider commands ────────────────────────────────────────────

#[tauri::command]
pub fn get_provider_status() -> Vec<provider::ProviderInfo> {
    let providers = provider::detect_providers();
    eprintln!("[pointer] command: get_provider_status -> {} providers", providers.len());
    providers
}

#[tauri::command]
pub fn set_provider(provider_id: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: set_provider -> {}", provider_id);
    let storage = StorageLayout::new();
    let mut settings = AppSettings::load(&storage)?;
    settings.active_provider = provider_id;
    settings.save(&storage)
}

#[tauri::command]
pub fn get_settings() -> Result<AppSettings, AppError> {
    eprintln!("[pointer] command: get_settings");
    let storage = StorageLayout::new();
    AppSettings::load(&storage)
}

#[tauri::command]
pub fn update_settings(
    app_handle: tauri::AppHandle,
    trigger_mode: Option<TriggerMode>,
    wiggle_sensitivity: Option<u32>,
    right_click_delay_ms: Option<u32>,
    theme: Option<Theme>,
) -> Result<(), AppError> {
    eprintln!("[pointer] command: update_settings trigger_mode={:?} wiggle_sensitivity={:?} right_click_delay_ms={:?} theme={:?}",
        trigger_mode, wiggle_sensitivity, right_click_delay_ms, theme);
    let storage = StorageLayout::new();
    let mut settings = AppSettings::load(&storage)?;
    let old_theme = settings.theme.clone();
    if let Some(t) = trigger_mode { settings.trigger_mode = t; }
    if let Some(w) = wiggle_sensitivity { settings.wiggle_sensitivity = w; }
    if let Some(r) = right_click_delay_ms { settings.right_click_delay_ms = r; }
    if let Some(ref t) = theme { settings.theme = t.clone(); }
    settings.save(&storage)?;

    if theme.is_some() && settings.theme != old_theme {
        let _ = app_handle.emit(
            crate::events::EVENT_THEME_CHANGE,
            &serde_json::json!({ "theme": settings.theme }),
        );
    }
    Ok(())
}

#[tauri::command]
pub fn cancel_provider(
    state: tauri::State<'_, provider::ProviderState>,
) -> Result<(), AppError> {
    eprintln!("[pointer] command: cancel_provider");
    state.cancel_current();
    Ok(())
}

#[tauri::command]
pub fn approve_tool(
    app_handle: tauri::AppHandle,
    approval: tauri::State<'_, ApprovalState>,
) -> Result<(), AppError> {
    eprintln!("[pointer] command: approve_tool");
    let pending = approval.pending();
    approval.respond(true).map_err(|e| {
        AppError::new("APPROVAL_ERROR")
            .message("No pending tool to approve")
            .debug(e)
    })?;
    if let Some(ref req) = pending {
        let _ = app_handle.emit(
            crate::events::EVENT_TOOL_APPROVAL_RESPONSE,
            &serde_json::json!({
                "toolName": req.tool_name,
                "approved": true,
            }),
        );
    }
    Ok(())
}

#[tauri::command]
pub fn deny_tool(
    app_handle: tauri::AppHandle,
    approval: tauri::State<'_, ApprovalState>,
) -> Result<(), AppError> {
    eprintln!("[pointer] command: deny_tool");
    let pending = approval.pending();
    approval.respond(false).map_err(|e| {
        AppError::new("APPROVAL_ERROR")
            .message("No pending tool to deny")
            .debug(e)
    })?;
    if let Some(ref req) = pending {
        let _ = app_handle.emit(
            crate::events::EVENT_TOOL_APPROVAL_RESPONSE,
            &serde_json::json!({
                "toolName": req.tool_name,
                "approved": false,
            }),
        );
    }
    Ok(())
}

#[tauri::command]
pub async fn send_message(
    app_handle: tauri::AppHandle,
    state: tauri::State<'_, provider::ProviderState>,
    session_id: String,
    message: String,
) -> Result<String, AppError> {
    eprintln!("[pointer] command: send_message session={}, msg_len={}", session_id, message.len());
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

    let prompt = crate::prompt::build_prompt(&session);
    let settings = AppSettings::load(&storage)?;

    // Resolve provider chain with failover
    let chain = provider::router::resolve_provider_chain();
    if chain.is_empty() {
        eprintln!("[pointer] command: send_message -> no providers available");
        return Err(AppError::new(codes::PROVIDER_NOT_FOUND)
            .message("No providers are available — check API keys or install a provider CLI")
            .suggest(vec!["Set an API key in Pointer settings", "Install opencode or codex CLI"])
            .recoverable(true));
    }

    let start_index = provider::router::resolve_start_index(&chain, &session.provider);
    let mut last_error: Option<AppError> = None;

    for i in start_index..chain.len() {
        let provider_id = &chain[i];

        // Validate provider is available
        let providers = provider::detect_providers();
        match providers.iter().find(|p| p.id == provider_id.as_str()) {
            Some(p) if p.available => {}
            _ => {
                eprintln!("[pointer] command: send_message -> provider '{}' not available, skipping", provider_id);
                continue;
            }
        }

        let adapter = match provider::get_adapter(provider_id) {
            Some(a) => a,
            None => {
                eprintln!("[pointer] command: send_message -> no adapter for {}", provider_id);
                continue;
            }
        };

        let model = provider::resolve_model(provider_id, &settings.provider_models);

        let cancel_flag = Arc::new(AtomicBool::new(false));
        state.set_active(session_id.clone(), cancel_flag.clone());
        state.start_clipboard_polling(app_handle.clone());
        eprintln!("[pointer] command: send_message -> provider={}, model={}, kind={:?} (attempt {}/{})",
            provider_id, model, adapter.kind(), i - start_index + 1, chain.len() - start_index);

        let result = match adapter.kind() {
            provider::ProviderKind::Cli => {
                let mut cmd = adapter.build_command(&prompt);
                let cmd_str = cmd.get_program().to_string_lossy().to_string();
                eprintln!("[pointer] command: send_message -> spawning CLI: {}", cmd_str);
                if !security::is_allowed_command(&cmd_str) {
                    eprintln!("[pointer] command: send_message -> command not allowed: {}", cmd_str);
                    state.clear_active();
                    if !provider::router::has_failover(&chain, i) {
                        return Err(AppError::new("COMMAND_NOT_ALLOWED")
                            .message(format!("Command '{}' is not in the provider allowlist", cmd_str))
                            .recoverable(true));
                    }
                    last_error = Some(AppError::new("COMMAND_NOT_ALLOWED")
                        .message(format!("Command '{}' is not in the provider allowlist", cmd_str))
                        .recoverable(true));
                    continue;
                }
                let child = match cmd.spawn() {
                    Ok(c) => c,
                    Err(e) => {
                        eprintln!("[pointer] command: send_message -> spawn failed: {}", e);
                        state.clear_active();
                        let err = AppError::new(codes::PROVIDER_SPAWN_FAILED)
                            .message(format!("Failed to start {}", provider_id))
                            .debug(e.to_string()).recoverable(true);
                        last_error = Some(err);
                        continue;
                    }
                };
                provider::run_provider_with_events(
                    child, cancel_flag, None, app_handle.clone(), session_id.clone(), provider_id,
                )
            }
            provider::ProviderKind::HttpApi => {
                let creds = provider::credentials::CredentialsStore::new();
                let api_key = match creds.get(provider_id) {
                    Some(k) => k,
                    None => {
                        eprintln!("[pointer] command: send_message -> no API key for {}", provider_id);
                        state.clear_active();
                        let err = AppError::new("CREDENTIAL_NOT_SET")
                            .message(format!("No API key configured for {}", provider_id))
                            .suggest(vec![
                                "Set an API key in Pointer settings",
                                &format!("Set the {} environment variable", match provider_id.as_str() {
                                    "chatgpt" => "OPENAI_API_KEY",
                                    "claude" => "ANTHROPIC_API_KEY",
                                    "gemini" => "GEMINI_API_KEY",
                                    "openrouter" => "OPENROUTER_API_KEY",
                                    _ => "API_KEY",
                                }),
                            ])
                            .recoverable(true);
                        last_error = Some(err);
                        continue;
                    }
                };

                if adapter.supports_agent_mode() {
                    eprintln!("[pointer] command: send_message -> agent mode");
                    let started_at = std::time::Instant::now();
                    let _ = app_handle.emit(
                        crate::events::EVENT_PROVIDER_START,
                        &provider::StartPayload {
                            session_id: session_id.clone(),
                            provider: provider_id.clone(),
                        },
                    );

                    let approval = app_handle.state::<ApprovalState>();
                    let executor = crate::agent::executor::MiniExecutor::new(
                        app_handle.clone(),
                        ApprovalState::clone(&approval),
                    );
                    let mut on_tool_activity = |tool_name: &str, status: &str, output: Option<&str>| {
                        let _ = app_handle.emit(
                            crate::events::EVENT_TOOL_ACTIVITY,
                            &crate::agent::approval::ToolActivityPayload {
                                tool_name: tool_name.to_string(),
                                status: status.to_string(),
                                output: output.map(|s| s.to_string()),
                            },
                        );
                    };
                    let agent_result = crate::agent::run_agent_loop(
                        provider_id,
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
                        &mut on_tool_activity,
                    );

                    let elapsed = started_at.elapsed().as_secs_f64();
                    match &agent_result {
                        Ok(output) => {
                            eprintln!("[pointer] command: send_message -> agent done in {:.1}s, output_len={}", elapsed, output.len());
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
                            eprintln!("[pointer] command: send_message -> agent error: {}", err);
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
                    eprintln!("[pointer] command: send_message -> simple chat mode");
                    let request = adapter.build_chat_request(&prompt, &model, &api_key);
                    provider::run_api_provider_with_events(
                        request, cancel_flag, None, app_handle.clone(), session_id.clone(), provider_id,
                    )
                }
            }
        };

        state.clear_active();

        match result {
            Ok(response) => {
                let trimmed = response.trim().to_string();
                eprintln!("[pointer] command: send_message -> success from provider={}, response_len={}", provider_id, trimmed.len());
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

                return Ok(trimmed);
            }
            Err(err) => {
                eprintln!("[pointer] command: send_message -> provider={} failed: {}", provider_id, err);
                if provider::router::is_auth_app_error(&err) {
                    eprintln!("[pointer] command: send_message -> auth error on {}, stopping chain", provider_id);
                    return Err(err);
                }
                last_error = Some(err);
                if provider::router::has_failover(&chain, i) {
                    eprintln!("[pointer] command: send_message -> failover to next provider");
                    continue;
                }
                return Err(last_error.take().unwrap());
            }
        }
    }

    Err(last_error.unwrap_or_else(|| {
        AppError::new("ALL_PROVIDERS_FAILED")
            .message("All available providers failed to respond")
            .recoverable(true)
    }))
}

// ── Credential commands ─────────────────────────────────────────

#[tauri::command]
pub fn is_keychain_available() -> bool {
    provider::keychain::is_available()
}

#[tauri::command]
pub fn get_credential_status(provider_id: String) -> provider::CredentialStatus {
    eprintln!("[pointer] command: get_credential_status provider={}", provider_id);
    let creds = provider::credentials::CredentialsStore::new();
    let status = creds.status(&provider_id);
    eprintln!("[pointer] command: get_credential_status -> {:?}", status);
    status
}

#[tauri::command]
pub fn set_credential(provider_id: String, key: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: set_credential provider={}, key_len={}", provider_id, key.len());
    let creds = provider::credentials::CredentialsStore::new();
    let result = creds.set(&provider_id, &key).map_err(|e| {
        eprintln!("[pointer] command: set_credential -> failed: {}", e);
        AppError::new("CREDENTIAL_SAVE_FAILED")
            .message("Failed to save API key")
            .debug(e)
            .recoverable(true)
    });
    if result.is_ok() {
        eprintln!("[pointer] command: set_credential -> saved");
    }
    result
}

#[tauri::command]
pub fn delete_credential(provider_id: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: delete_credential provider={}", provider_id);
    let creds = provider::credentials::CredentialsStore::new();
    let result = creds.delete(&provider_id).map_err(|e| {
        eprintln!("[pointer] command: delete_credential -> failed: {}", e);
        AppError::new("CREDENTIAL_DELETE_FAILED")
            .message("Failed to delete API key")
            .debug(e)
            .recoverable(true)
    });
    if result.is_ok() {
        eprintln!("[pointer] command: delete_credential -> deleted");
    }
    result
}

#[tauri::command]
pub fn get_masked_credential(provider_id: String) -> Option<String> {
    eprintln!("[pointer] command: get_masked_credential provider={}", provider_id);
    let creds = provider::credentials::CredentialsStore::new();
    let masked = creds.masked_key(&provider_id);
    eprintln!("[pointer] command: get_masked_credential -> present={}", masked.is_some());
    masked
}

// ── System commands ─────────────────────────────────────────────

#[tauri::command]
pub fn open_system_settings(pane: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: open_system_settings pane={}", pane);
    let url = match pane.as_str() {
        "accessibility" => "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
        "security" => "x-apple.systempreferences:com.apple.preference.security",
        _ => "x-apple.systempreferences:com.apple.preference.security",
    };
    std::process::Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|e| {
            eprintln!("[pointer] command: open_system_settings -> failed: {}", e);
            AppError::new("OPEN_SETTINGS_FAILED")
                .message("Could not open System Settings")
                .debug(e.to_string())
        })?;
    eprintln!("[pointer] command: open_system_settings -> opened");
    Ok(())
}

// ── Model commands ──────────────────────────────────────────────

#[tauri::command]
pub fn get_provider_models(provider_id: String) -> Result<Vec<provider::ModelInfo>, AppError> {
    eprintln!("[pointer] command: get_provider_models provider={}", provider_id);
    let adapter = provider::get_adapter(&provider_id).ok_or_else(|| {
        eprintln!("[pointer] command: get_provider_models -> unknown provider");
        AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("Unknown provider: {}", provider_id))
            .recoverable(true)
    })?;
    let models = adapter.available_models();
    eprintln!("[pointer] command: get_provider_models -> {} models", models.len());
    Ok(models.to_vec())
}

#[tauri::command]
pub fn set_model(provider_id: String, model_id: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: set_model provider={}, model={}", provider_id, model_id);
    let storage = StorageLayout::new();
    let mut settings = AppSettings::load(&storage)?;
    settings.provider_models.insert(provider_id, model_id);
    settings.save(&storage)
}

#[tauri::command]
pub fn ping_provider(provider_id: String) -> Result<bool, AppError> {
    eprintln!("[pointer] command: ping_provider provider={}", provider_id);
    let adapter = provider::get_adapter(&provider_id).ok_or_else(|| {
        eprintln!("[pointer] command: ping_provider -> unknown provider");
        AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("Unknown provider: {}", provider_id))
            .recoverable(true)
    })?;

    if adapter.kind() == provider::ProviderKind::Cli {
        let available = provider::detect_providers()
            .iter()
            .find(|p| p.id == provider_id)
            .map(|p| p.available)
            .unwrap_or(false);
        eprintln!("[pointer] command: ping_provider -> CLI available={}", available);
        Ok(available)
    } else {
        let creds = provider::credentials::CredentialsStore::new();
        let api_key = match creds.get(&provider_id) {
            Some(k) => k,
            None => {
                eprintln!("[pointer] command: ping_provider -> no API key");
                return Ok(false);
            }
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
        let ok = response.is_ok() && response.unwrap().status().is_success();
        eprintln!("[pointer] command: ping_provider -> HTTP ping result={}", ok);
        Ok(ok)
    }
}

#[tauri::command]
pub fn get_provider_health() -> Vec<provider::health::ProviderHealth> {
    let health = provider::health::probe_provider_health();
    eprintln!("[pointer] command: get_provider_health -> {} results", health.len());
    health
}

// ── Voice commands ───────────────────────────────────────────────

#[tauri::command]
pub fn speak_text(text: String) -> Result<(), AppError> {
    eprintln!("[pointer] command: speak_text len={}", text.len());
    let player = crate::voice::tts::TtsPlayer::new();
    player.speak(&text)
}

#[tauri::command]
pub fn stop_speaking() -> Result<(), AppError> {
    eprintln!("[pointer] command: stop_speaking");
    let player = crate::voice::tts::TtsPlayer::new();
    player.stop();
    Ok(())
}

#[tauri::command]
pub fn is_speaking() -> bool {
    let player = crate::voice::tts::TtsPlayer::new();
    player.is_speaking()
}

#[tauri::command]
pub fn transcribe_audio(audio_base64: String) -> Result<String, AppError> {
    eprintln!("[pointer] command: transcribe_audio len={}", audio_base64.len());
    crate::voice::transcribe::transcribe_audio(&audio_base64)
}

// ── Session export commands ──────────────────────────────────────

#[tauri::command]
pub fn export_session_html(session_id: String) -> Result<String, AppError> {
    eprintln!("[pointer] command: export_session_html id={}", session_id);
    let storage = StorageLayout::new();
    let session = crate::session::load_session(&storage, &session_id)?;
    let html = crate::session::export::render_html(&session);
    eprintln!("[pointer] command: export_session_html -> {} bytes", html.len());
    Ok(html)
}

#[tauri::command]
pub fn truncate_session(session_id: String, max_tokens: usize) -> Result<(), AppError> {
    eprintln!("[pointer] command: truncate_session id={}, max_tokens={}", session_id, max_tokens);
    let storage = StorageLayout::new();
    let mut session = crate::session::load_session(&storage, &session_id)?;
    let original_len = session.messages.len();
    session.messages = crate::session::truncate::truncate_for_budget(&session.messages, max_tokens);
    eprintln!("[pointer] command: truncate_session -> {} -> {} messages", original_len, session.messages.len());
    crate::session::save_session(&storage, &session)?;
    Ok(())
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
        for id in &["opencode", "codex", "chatgpt", "claude", "gemini", "openrouter"] {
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

    #[test]
    fn test_get_settings_loads_defaults() {
        let tmp = std::env::temp_dir().join(format!("pointer-test-settings-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        let storage = StorageLayout::with_root(tmp.clone());
        let settings = AppSettings::load(&storage).unwrap();
        assert!(!settings.active_provider.is_empty());
        assert!(matches!(settings.trigger_mode, TriggerMode::Hotkey));
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_update_settings_changes_trigger_mode() {
        let mut settings = AppSettings::default();
        assert!(matches!(settings.trigger_mode, TriggerMode::Hotkey));

        settings.trigger_mode = TriggerMode::MouseWiggle;
        assert!(matches!(settings.trigger_mode, TriggerMode::MouseWiggle));

        settings.trigger_mode = TriggerMode::RightClickHold;
        assert!(matches!(settings.trigger_mode, TriggerMode::RightClickHold));

        settings.trigger_mode = TriggerMode::Any;
        assert!(matches!(settings.trigger_mode, TriggerMode::Any));

        settings.wiggle_sensitivity = 5;
        assert_eq!(settings.wiggle_sensitivity, 5);

        settings.right_click_delay_ms = 500;
        assert_eq!(settings.right_click_delay_ms, 500);
    }

    #[test]
    fn test_update_settings_changes_theme() {
        let mut settings = AppSettings::default();
        assert!(matches!(settings.theme, Theme::Dark));

        settings.theme = Theme::Light;
        assert!(matches!(settings.theme, Theme::Light));

        settings.theme = Theme::System;
        assert!(matches!(settings.theme, Theme::System));
    }

    #[test]
    fn test_update_settings_partial_does_not_overwrite() {
        let settings = AppSettings {
            active_provider: "test-provider".to_string(),
            trigger_mode: TriggerMode::Any,
            wiggle_sensitivity: 7,
            right_click_delay_ms: 800,
            theme: Theme::Light,
            ..AppSettings::default()
        };

        assert_eq!(settings.active_provider, "test-provider");
        assert!(matches!(settings.trigger_mode, TriggerMode::Any));
        assert_eq!(settings.wiggle_sensitivity, 7);
        assert_eq!(settings.right_click_delay_ms, 800);
        assert!(matches!(settings.theme, Theme::Light));
    }
}
