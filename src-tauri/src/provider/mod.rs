pub mod chatgpt;
pub mod claude;
pub mod codex;
pub mod credentials;
pub mod gemini;
pub mod health;
pub mod keychain;
pub mod opencode;
pub mod openrouter;
pub mod process;
pub mod router;
pub mod runner;
pub mod sse;

use std::collections::HashMap;
use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use tauri::Emitter;

use crate::context::clipboard::ClipboardPoller;
use crate::error::AppError;

// ── Types ─────────────────────────────────────────────────────────

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProviderKind {
    Cli,
    HttpApi,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub label: String,
    pub context_window: u64,
    pub supports_agent: bool,
}

pub(crate) fn models_from_static(list: &[(&str, &str, u64, bool)]) -> Vec<ModelInfo> {
    list.iter()
        .map(|(id, label, ctx, agent)| ModelInfo {
            id: id.to_string(),
            label: label.to_string(),
            context_window: *ctx,
            supports_agent: *agent,
        })
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CredentialStatus {
    Set,
    EnvVar,
    None,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderInfo {
    pub id: String,
    pub label: String,
    pub kind: ProviderKind,
    pub available: bool,
    pub path: String,
    pub credential_status: CredentialStatus,
    pub supports_images: bool,
    pub supports_session: bool,
    pub supports_agent: bool,
    pub models: Vec<ModelInfo>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChunkPayload {
    pub session_id: String,
    pub chunk: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartPayload {
    pub session_id: String,
    pub provider: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DonePayload {
    pub session_id: String,
    pub full_text: String,
    pub elapsed_secs: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ErrorPayload {
    pub session_id: String,
    pub error: String,
    pub message: String,
}

#[derive(Debug)]
pub enum ProviderRequest {
    #[allow(dead_code)]
    Cli(Command),
    Http(ProviderHttpRequest),
}

#[derive(Debug)]
pub struct ProviderHttpRequest {
    pub url: String,
    pub method: String,
    pub headers: Vec<(String, String)>,
    pub body: serde_json::Value,
    pub stream: bool,
}

// ── Provider trait ───────────────────────────────────────────────

pub trait Provider: Send + Sync {
    fn id(&self) -> &str;
    fn label(&self) -> &str;
    fn kind(&self) -> ProviderKind;
    fn default_model(&self) -> &str;
    fn available_models(&self) -> &[ModelInfo];

    fn supports_images(&self) -> bool;
    fn supports_session(&self) -> bool;
    fn supports_agent_mode(&self) -> bool { false }

    /// CLI providers implement this.
    fn build_command(&self, prompt: &str) -> Command {
        let _ = prompt;
        panic!("CLI build_command not implemented")
    }

    /// HTTP providers implement this.
    fn build_chat_request(&self, prompt: &str, _model: &str, _api_key: &str) -> ProviderHttpRequest {
        let _ = prompt;
        panic!("HTTP chat not implemented for {}", self.id())
    }
}

// ── Active request tracking ──────────────────────────────────────

#[allow(dead_code)]
pub struct ActiveRequest {
    pub session_id: String,
    pub cancel_flag: Arc<AtomicBool>,
}

pub struct ProviderState {
    pub active: Mutex<Option<ActiveRequest>>,
    pub clipboard_poller: Mutex<Option<ClipboardPoller>>,
}

impl ProviderState {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
            clipboard_poller: Mutex::new(None),
        }
    }

    pub fn cancel_current(&self) {
        if let Ok(mut guard) = self.active.lock() {
            if let Some(req) = guard.take() {
                req.cancel_flag.store(true, Ordering::SeqCst);
            }
        }
    }

    pub fn start_clipboard_polling(&self, app_handle: tauri::AppHandle) {
        self.stop_clipboard_polling();
        let poller = ClipboardPoller::start(app_handle);
        if let Ok(mut guard) = self.clipboard_poller.lock() {
            *guard = Some(poller);
        }
        eprintln!("[pointer] provider: clipboard polling started");
    }

    pub fn stop_clipboard_polling(&self) {
        if let Ok(mut guard) = self.clipboard_poller.lock() {
            if let Some(poller) = guard.take() {
                poller.stop();
                eprintln!("[pointer] provider: clipboard polling stopped");
            }
        }
    }

    pub fn set_active(&self, session_id: String, cancel_flag: Arc<AtomicBool>) {
        self.cancel_current();
        if let Ok(mut guard) = self.active.lock() {
            *guard = Some(ActiveRequest {
                session_id,
                cancel_flag,
            });
        }
    }

    pub fn clear_active(&self) {
        self.stop_clipboard_polling();
        if let Ok(mut guard) = self.active.lock() {
            *guard = None;
        }
    }

    #[allow(dead_code)]
    pub fn active_session_id(&self) -> Option<String> {
        self.active
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|r| r.session_id.clone()))
    }
}

// ── Provider detection ───────────────────────────────────────────

fn detect_binary(name: &str) -> Option<String> {
    let output = Command::new("which").arg(name).output().ok()?;
    if output.status.success() {
        Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        None
    }
}

pub fn detect_providers() -> Vec<ProviderInfo> {
    let creds = credentials::CredentialsStore::new();
    let mut providers: Vec<ProviderInfo> = Vec::new();

    // CLI providers
    for cfg in crate::provider::CLI_PROVIDERS.iter() {
        let path = detect_binary(cfg.id);
        providers.push(ProviderInfo {
            id: cfg.id.to_string(),
            label: cfg.label.to_string(),
            kind: ProviderKind::Cli,
            available: path.is_some(),
            path: path.unwrap_or_default(),
            credential_status: CredentialStatus::None,
            supports_images: cfg.supports_images,
            supports_session: cfg.supports_session,
            supports_agent: cfg.supports_agent,
            models: cfg.models.to_vec(),
        });
    }

    // HTTP API providers
    for cfg in crate::provider::API_PROVIDERS.iter() {
        let status = creds.status(cfg.id);
        providers.push(ProviderInfo {
            id: cfg.id.to_string(),
            label: cfg.label.to_string(),
            kind: ProviderKind::HttpApi,
            available: matches!(status, CredentialStatus::Set | CredentialStatus::EnvVar),
            path: String::new(),
            credential_status: status,
            supports_images: cfg.supports_images,
            supports_session: cfg.supports_session,
            supports_agent: cfg.supports_agent,
            models: cfg.models.to_vec(),
        });
    }

    providers
}

/// Look up a provider adapter by ID.
pub fn get_adapter(id: &str) -> Option<Box<dyn Provider>> {
    match id {
        "opencode" => Some(Box::new(opencode::OpenCodeProvider)),
        "codex" => Some(Box::new(codex::CodexProvider)),
        "chatgpt" => Some(Box::new(chatgpt::ChatGptProvider)),
        "claude" => Some(Box::new(claude::ClaudeProvider)),
        "gemini" => Some(Box::new(gemini::GeminiProvider)),
        "openrouter" => Some(Box::new(openrouter::OpenRouterProvider)),
        _ => None,
    }
}

/// Resolve the model to use for a provider.
pub fn resolve_model(provider_id: &str, provider_models: &HashMap<String, String>) -> String {
    if let Some(model) = provider_models.get(provider_id) {
        if !model.is_empty() {
            return model.clone();
        }
    }
    // Fall back to default model
    if let Some(adapter) = get_adapter(provider_id) {
        return adapter.default_model().to_string();
    }
    "unknown".to_string()
}

// ── Provider registry constants ──────────────────────────────────

use std::sync::LazyLock;

pub struct CliProviderConfig {
    pub id: &'static str,
    pub label: &'static str,
    pub supports_images: bool,
    pub supports_session: bool,
    pub supports_agent: bool,
    pub models: &'static [ModelInfo],
}

pub struct ApiProviderConfig {
    pub id: &'static str,
    pub label: &'static str,
    pub supports_images: bool,
    pub supports_session: bool,
    pub supports_agent: bool,
    pub models: &'static [ModelInfo],
}

pub static CLI_PROVIDERS: LazyLock<Vec<CliProviderConfig>> = LazyLock::new(|| {
    vec![
        CliProviderConfig {
            id: "opencode",
            label: "OpenCode",
            supports_images: false,
            supports_session: false,
            supports_agent: false,
            models: &[],
        },
        CliProviderConfig {
            id: "codex",
            label: "Codex",
            supports_images: false,
            supports_session: false,
            supports_agent: false,
            models: &[],
        },
    ]
});

pub static API_PROVIDERS: LazyLock<Vec<ApiProviderConfig>> = LazyLock::new(|| {
    vec![
        ApiProviderConfig {
            id: "chatgpt",
            label: "ChatGPT",
            supports_images: true,
            supports_session: true,
            supports_agent: true,
            models: &chatgpt::MODELS,
        },
        ApiProviderConfig {
            id: "claude",
            label: "Claude",
            supports_images: true,
            supports_session: true,
            supports_agent: true,
            models: &claude::MODELS,
        },
        ApiProviderConfig {
            id: "gemini",
            label: "Gemini",
            supports_images: true,
            supports_session: false,
            supports_agent: false,
            models: &gemini::MODELS,
        },
        ApiProviderConfig {
            id: "openrouter",
            label: "OpenRouter",
            supports_images: true,
            supports_session: true,
            supports_agent: true,
            models: &openrouter::MODELS,
        },
    ]
});

// ── High-level provider runner (CLI + HTTP) ─────────────────────

use crate::events;

/// Run a CLI provider with event emission.
pub fn run_provider_with_events(
    child: Child,
    cancel_flag: Arc<AtomicBool>,
    timeout_secs: Option<u64>,
    app_handle: tauri::AppHandle,
    session_id: String,
    provider_id: &str,
) -> Result<String, AppError> {
    use std::time::Instant;

    let sid = session_id.clone();
    let pid = provider_id.to_string();
    let started_at = Instant::now();

    let _ = app_handle.emit(
        events::EVENT_PROVIDER_START,
        &StartPayload {
            session_id: sid.clone(),
            provider: pid,
        },
    );

    let result = process::run_provider(child, cancel_flag, timeout_secs, &mut |chunk| {
        let _ = app_handle.emit(
            events::EVENT_PROVIDER_CHUNK,
            &ChunkPayload {
                session_id: sid.clone(),
                chunk: chunk.to_string(),
            },
        );
    });

    emit_done_or_error(&result, &app_handle, &sid, started_at.elapsed().as_secs_f64());
    result
}

/// Run an HTTP API provider with event emission.
pub fn run_api_provider_with_events(
    request: ProviderHttpRequest,
    cancel_flag: Arc<AtomicBool>,
    timeout_secs: Option<u64>,
    app_handle: tauri::AppHandle,
    session_id: String,
    provider_id: &str,
) -> Result<String, AppError> {
    use std::time::Instant;

    let sid = session_id.clone();
    let pid = provider_id.to_string();
    let started_at = Instant::now();

    let _ = app_handle.emit(
        events::EVENT_PROVIDER_START,
        &StartPayload {
            session_id: sid.clone(),
            provider: pid,
        },
    );

    let result = runner::run_api_provider(request, cancel_flag, timeout_secs, &mut |chunk| {
        let _ = app_handle.emit(
            events::EVENT_PROVIDER_CHUNK,
            &ChunkPayload {
                session_id: sid.clone(),
                chunk: chunk.to_string(),
            },
        );
    });

    emit_done_or_error(&result, &app_handle, &sid, started_at.elapsed().as_secs_f64());
    result
}

fn emit_done_or_error(
    result: &Result<String, AppError>,
    app_handle: &tauri::AppHandle,
    session_id: &str,
    elapsed_secs: f64,
) {
    match result {
        Ok(output) => {
            let _ = app_handle.emit(
                events::EVENT_PROVIDER_DONE,
                &DonePayload {
                    session_id: session_id.to_string(),
                    full_text: output.clone(),
                    elapsed_secs,
                },
            );
        }
        Err(err) => {
            let _ = app_handle.emit(
                events::EVENT_PROVIDER_ERROR,
                &ErrorPayload {
                    session_id: session_id.to_string(),
                    error: err.code.clone(),
                    message: err.message.clone(),
                },
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_adapter_known() {
        assert!(get_adapter("opencode").is_some());
        assert!(get_adapter("codex").is_some());
        assert!(get_adapter("chatgpt").is_some());
        assert!(get_adapter("claude").is_some());
        assert!(get_adapter("gemini").is_some());
        assert!(get_adapter("openrouter").is_some());
    }

    #[test]
    fn test_get_adapter_unknown() {
        assert!(get_adapter("nonexistent").is_none());
    }

    #[test]
    fn test_detect_providers_returns_list() {
        let providers = detect_providers();
        assert!(!providers.is_empty());
        for p in &providers {
            assert!(!p.id.is_empty());
            assert!(!p.label.is_empty());
        }
    }

    #[test]
    fn test_detect_binary_finds_echo() {
        let path = detect_binary("echo");
        assert!(path.is_some(), "echo should be found via which");
        assert!(!path.unwrap().is_empty());
    }

    #[test]
    fn test_detect_binary_missing() {
        assert!(detect_binary("nonexistent-command-12345").is_none());
    }

    #[test]
    fn test_provider_kind_detected() {
        let providers = detect_providers();
        let opencode = providers.iter().find(|p| p.id == "opencode").unwrap();
        assert_eq!(opencode.kind, ProviderKind::Cli);
        let chatgpt = providers.iter().find(|p| p.id == "chatgpt").unwrap();
        assert_eq!(chatgpt.kind, ProviderKind::HttpApi);
    }

    #[test]
    fn test_provider_info_serialization() {
        let info = ProviderInfo {
            id: "test".into(),
            label: "Test".into(),
            kind: ProviderKind::HttpApi,
            available: true,
            path: String::new(),
            credential_status: CredentialStatus::None,
            supports_images: false,
            supports_session: false,
            supports_agent: true,
            models: vec![ModelInfo {
                id: "m1".into(),
                label: "Model 1".into(),
                context_window: 1000,
                supports_agent: true,
            }],
        };
        let json = serde_json::to_value(&info).unwrap();
        assert_eq!(json["kind"], "httpApi");
        assert_eq!(json["models"][0]["id"], "m1");
    }
}
