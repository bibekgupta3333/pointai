pub mod codex;
pub mod opencode;
pub mod process;

use std::process::{Child, Command};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Serialize;

use tauri::Emitter;

use crate::error::AppError;

/// ── Types ────────────────────────────────────────────────────────────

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

/// ── Provider trait ───────────────────────────────────────────────────

#[allow(dead_code)]
pub trait Provider: Send + Sync {
    fn id(&self) -> &str;
    fn label(&self) -> &str;
    fn build_command(&self, prompt: &str) -> Command;
    fn supports_images(&self) -> bool;
    fn supports_session(&self) -> bool;
}

/// ── Active request tracking ──────────────────────────────────────────

#[allow(dead_code)]
pub struct ActiveRequest {
    pub session_id: String,
    pub cancel_flag: Arc<AtomicBool>,
}

/// Managed state held in Tauri's app handle.
pub struct ProviderState {
    pub active: Mutex<Option<ActiveRequest>>,
}

impl ProviderState {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(None),
        }
    }

    /// Cancel the current active request (if any).
    pub fn cancel_current(&self) {
        if let Ok(mut guard) = self.active.lock() {
            if let Some(req) = guard.take() {
                req.cancel_flag
                    .store(true, Ordering::SeqCst);
            }
        }
    }

    /// Register a new active request (cancels any previous first).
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

/// ── Provider detection ──────────────────────────────────────────────

fn detect_binary(name: &str) -> Option<String> {
    let output = Command::new("which").arg(name).output().ok()?;
    if output.status.success() {
        Some(String::from_utf8_lossy(&output.stdout).trim().to_string())
    } else {
        None
    }
}

pub fn detect_providers() -> Vec<ProviderInfo> {
    let candidates: Vec<(&str, &str, bool, bool)> = vec![
        ("opencode", "OpenCode", false, false),
        ("codex", "Codex CLI", false, false),
    ];

    candidates
        .into_iter()
        .map(|(id, label, supports_images, supports_session)| {
            let path = detect_binary(id);
            ProviderInfo {
                id: id.to_string(),
                label: label.to_string(),
                available: path.is_some(),
                path: path.unwrap_or_default(),
                supports_images,
                supports_session,
            }
        })
        .collect()
}

/// Look up a provider adapter by ID.  Returns None for unknown providers.
pub fn get_adapter(id: &str) -> Option<Box<dyn Provider>> {
    match id {
        "opencode" => Some(Box::new(opencode::OpenCodeProvider)),
        "codex" => Some(Box::new(codex::CodexProvider)),
        _ => None,
    }
}

/// ── High-level provider runner (with event emission) ────────────────

/// Spawn, run, stream chunks, and emit lifecycle events for a provider.
///
/// Returns the full response text on success.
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

    let start = StartPayload {
        session_id: sid.clone(),
        provider: pid,
    };
    let _ = app_handle.emit(crate::events::EVENT_PROVIDER_START, &start);

    let result = process::run_provider(child, cancel_flag, timeout_secs, &mut |chunk| {
        let payload = ChunkPayload {
            session_id: sid.clone(),
            chunk: chunk.to_string(),
        };
        let _ = app_handle.emit(crate::events::EVENT_PROVIDER_CHUNK, &payload);
    });

    let elapsed = started_at.elapsed().as_secs_f64();
    match &result {
        Ok(output) => {
            let done = DonePayload {
                session_id: sid.clone(),
                full_text: output.clone(),
                elapsed_secs: elapsed,
            };
            let _ = app_handle.emit(crate::events::EVENT_PROVIDER_DONE, &done);
        }
        Err(err) => {
            let err_payload = ErrorPayload {
                session_id: sid.clone(),
                error: err.code.clone(),
                message: err.message.clone(),
            };
            let _ = app_handle.emit(crate::events::EVENT_PROVIDER_ERROR, &err_payload);
        }
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_adapter_known() {
        assert!(get_adapter("opencode").is_some());
        assert!(get_adapter("codex").is_some());
    }

    #[test]
    fn test_get_adapter_unknown() {
        assert!(get_adapter("nonexistent").is_none());
    }

    #[test]
    fn test_detect_providers_returns_list() {
        let providers = detect_providers();
        assert!(!providers.is_empty(), "should detect at least opencode or codex");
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
}
