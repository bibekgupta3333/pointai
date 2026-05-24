use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use crate::error::{AppError, codes};
use crate::provider::credentials::CredentialsStore;
use super::{detect_providers, get_adapter, ProviderKind};

/// Priority order for failover chain — highest priority first.
pub const PROVIDER_ORDER: &[&str] = &["openrouter", "claude", "chatgpt", "gemini", "opencode", "codex"];

/// Check if an HTTP status code is an auth error — stops the chain immediately.
pub fn is_auth_error(status: u16) -> bool {
    matches!(status, 401 | 403)
}

/// Check if an HTTP status code is retryable — fall through to next provider.
pub fn is_retryable_error(status: u16) -> bool {
    matches!(status, 408 | 425 | 429 | 500..=599)
}

/// Check if a provider error should trigger failover to the next provider.
pub fn is_retryable_app_error(err: &AppError) -> bool {
    matches!(err.code.as_str(),
        "PROVIDER_TIMEOUT" | "NETWORK_ERROR" | "RATE_LIMITED" | "API_ERROR"
    ) && err.recoverable
}

/// Check if a provider error is an auth error — chain must stop.
pub fn is_auth_app_error(err: &AppError) -> bool {
    err.code == "CREDENTIAL_INVALID"
}

/// Resolve the provider chain: available providers in priority order.
///
/// Returns provider IDs sorted by PROVIDER_ORDER, filtering to those
/// that are available (CLI binary found or API key set).
pub fn resolve_provider_chain() -> Vec<String> {
    let available = detect_providers();
    let mut chain: Vec<String> = Vec::new();
    for id in PROVIDER_ORDER {
        if available.iter().any(|p| p.id == *id && p.available) {
            chain.push(id.to_string());
        }
    }
    chain
}

/// Check if any provider is available in the chain beyond the current index.
pub fn has_failover(chain: &[String], current_index: usize) -> bool {
    current_index + 1 < chain.len()
}

/// Get the active provider index in the chain, or use the preferred provider.
pub fn resolve_start_index(chain: &[String], preferred: &str) -> usize {
    chain.iter().position(|id| id == preferred).unwrap_or(0)
}

/// Result of a single provider attempt in the failover chain.
#[derive(Debug)]
pub enum AttemptResult {
    Success(String),
    AuthError(AppError),
    RetryableError(AppError),
    NonRetryableError(AppError),
}

/// Run a single provider attempt: resolve adapter, API key, and execute the callback.
///
/// Returns an AttemptResult that the caller can use to decide chain flow.
pub fn try_provider(
    provider_id: &str,
    model: &str,
    cancel_flag: Arc<AtomicBool>,
    execute: &dyn Fn(&str, &str, &str, &dyn super::Provider) -> Result<String, AppError>,
) -> AttemptResult {
    let adapter = match get_adapter(provider_id) {
        Some(a) => a,
        None => return AttemptResult::NonRetryableError(
            AppError::new(codes::UNSUPPORTED_PROVIDER)
                .message(format!("Provider '{}' not supported", provider_id))
        ),
    };

    let api_key = match adapter.kind() {
        ProviderKind::HttpApi => {
            let creds = CredentialsStore::new();
            match creds.get(provider_id) {
                Some(k) => k,
                None => return AttemptResult::RetryableError(
                    AppError::new("CREDENTIAL_NOT_SET")
                        .message(format!("No API key for {}", provider_id))
                        .recoverable(true)
                ),
            }
        }
        ProviderKind::Cli => String::new(),
    };

    let result = execute(provider_id, &api_key, model, &*adapter);

    match result {
        Ok(output) => AttemptResult::Success(output),
        Err(err) => {
            if is_auth_app_error(&err) {
                AttemptResult::AuthError(err)
            } else if is_retryable_app_error(&err) {
                AttemptResult::RetryableError(err)
            } else {
                AttemptResult::NonRetryableError(err)
            }
        }
    }
}

/// Active provider tracking — records which provider is currently running.
pub struct ActiveProvider {
    inner: Arc<std::sync::Mutex<Option<String>>>,
}

impl ActiveProvider {
    pub fn new() -> Self {
        Self { inner: Arc::new(std::sync::Mutex::new(None)) }
    }

    pub fn set(&self, provider_id: &str) {
        if let Ok(mut guard) = self.inner.lock() {
            *guard = Some(provider_id.to_string());
        }
    }

    pub fn clear(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            *guard = None;
        }
    }

    pub fn get(&self) -> Option<String> {
        self.inner.lock().ok().and_then(|g| g.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_provider_order_contains_known() {
        for id in &["openrouter", "claude", "chatgpt", "gemini", "opencode", "codex"] {
            assert!(PROVIDER_ORDER.contains(id), "{} missing from PROVIDER_ORDER", id);
        }
    }

    #[test]
    fn test_provider_order_no_duplicates() {
        let mut seen = std::collections::HashSet::new();
        for id in PROVIDER_ORDER {
            assert!(seen.insert(id), "duplicate {} in PROVIDER_ORDER", id);
        }
    }

    #[test]
    fn test_is_auth_error_true() {
        assert!(is_auth_error(401));
        assert!(is_auth_error(403));
    }

    #[test]
    fn test_is_auth_error_false() {
        assert!(!is_auth_error(200));
        assert!(!is_auth_error(404));
        assert!(!is_auth_error(429));
        assert!(!is_auth_error(500));
    }

    #[test]
    fn test_is_retryable_error_true() {
        assert!(is_retryable_error(408));
        assert!(is_retryable_error(425));
        assert!(is_retryable_error(429));
        assert!(is_retryable_error(500));
        assert!(is_retryable_error(502));
        assert!(is_retryable_error(503));
        assert!(is_retryable_error(599));
    }

    #[test]
    fn test_is_retryable_error_false() {
        assert!(!is_retryable_error(200));
        assert!(!is_retryable_error(401));
        assert!(!is_retryable_error(403));
        assert!(!is_retryable_error(404));
    }

    #[test]
    fn test_is_retryable_app_error_timeout() {
        let err = AppError::new("PROVIDER_TIMEOUT").recoverable(true);
        assert!(is_retryable_app_error(&err));
    }

    #[test]
    fn test_is_retryable_app_error_network() {
        let err = AppError::new("NETWORK_ERROR").recoverable(true);
        assert!(is_retryable_app_error(&err));
    }

    #[test]
    fn test_is_retryable_app_error_rate_limited() {
        let err = AppError::new("RATE_LIMITED").recoverable(true);
        assert!(is_retryable_app_error(&err));
    }

    #[test]
    fn test_is_retryable_app_error_api() {
        let err = AppError::new("API_ERROR").recoverable(true);
        assert!(is_retryable_app_error(&err));
    }

    #[test]
    fn test_is_retryable_app_error_non_recoverable() {
        let err = AppError::new("API_ERROR").recoverable(false);
        assert!(!is_retryable_app_error(&err));
    }

    #[test]
    fn test_is_retryable_app_error_wrong_code() {
        let err = AppError::new("STORAGE_SETUP_FAILED").recoverable(true);
        assert!(!is_retryable_app_error(&err));
    }

    #[test]
    fn test_is_auth_app_error() {
        let err = AppError::new("CREDENTIAL_INVALID");
        assert!(is_auth_app_error(&err));
    }

    #[test]
    fn test_is_auth_app_error_wrong_code() {
        let err = AppError::new("PROVIDER_TIMEOUT");
        assert!(!is_auth_app_error(&err));
    }

    #[test]
    fn test_has_failover_true() {
        let chain = vec!["a".into(), "b".into()];
        assert!(has_failover(&chain, 0));
    }

    #[test]
    fn test_has_failover_false_last() {
        let chain = vec!["a".into(), "b".into()];
        assert!(!has_failover(&chain, 1));
    }

    #[test]
    fn test_has_failover_single_provider() {
        let chain = vec!["a".into()];
        assert!(!has_failover(&chain, 0));
    }

    #[test]
    fn test_resolve_start_index_preferred_first() {
        let chain = vec!["b".into(), "a".into(), "c".into()];
        assert_eq!(resolve_start_index(&chain, "a"), 1);
    }

    #[test]
    fn test_resolve_start_index_preferred_not_found() {
        let chain = vec!["a".into(), "b".into()];
        assert_eq!(resolve_start_index(&chain, "z"), 0);
    }

    #[test]
    fn test_resolve_start_index_preferred_at_start() {
        let chain = vec!["a".into(), "b".into()];
        assert_eq!(resolve_start_index(&chain, "a"), 0);
    }

    #[test]
    fn test_try_provider_unknown_provider() {
        let result = try_provider("nonexistent", "model", Arc::new(AtomicBool::new(false)), &|_, _, _, _| {
            Ok("should not reach".into())
        });
        match result {
            AttemptResult::NonRetryableError(err) => {
                assert_eq!(err.code, "UNSUPPORTED_PROVIDER");
            }
            _ => panic!("expected NonRetryableError"),
        }
    }

    #[test]
    fn test_try_provider_success() {
        let result = try_provider("opencode", "", Arc::new(AtomicBool::new(false)), &|id, _, _, _| {
            Ok(format!("{} result", id))
        });
        match result {
            AttemptResult::Success(output) => assert_eq!(output, "opencode result"),
            _ => panic!("expected Success"),
        }
    }

    #[test]
    fn test_try_provider_retryable_error() {
        let result = try_provider("opencode", "", Arc::new(AtomicBool::new(false)), &|_, _, _, _| {
            Err(AppError::new("NETWORK_ERROR").recoverable(true))
        });
        match result {
            AttemptResult::RetryableError(_) => {}
            _ => panic!("expected RetryableError"),
        }
    }

    #[test]
    fn test_try_provider_auth_error() {
        let result = try_provider("opencode", "", Arc::new(AtomicBool::new(false)), &|_, _, _, _| {
            Err(AppError::new("CREDENTIAL_INVALID").recoverable(true))
        });
        match result {
            AttemptResult::AuthError(_) => {}
            _ => panic!("expected AuthError"),
        }
    }

    #[test]
    fn test_active_provider_roundtrip() {
        let ap = ActiveProvider::new();
        assert!(ap.get().is_none());
        ap.set("claude");
        assert_eq!(ap.get().as_deref(), Some("claude"));
        ap.clear();
        assert!(ap.get().is_none());
    }

    #[test]
    fn test_active_provider_overwrite() {
        let ap = ActiveProvider::new();
        ap.set("claude");
        ap.set("chatgpt");
        assert_eq!(ap.get().as_deref(), Some("chatgpt"));
    }

    #[test]
    fn test_resolve_provider_chain_returns_vec() {
        let chain = resolve_provider_chain();
        // Should not crash — may be empty or contain available providers
        assert!(chain.iter().all(|id| PROVIDER_ORDER.contains(&id.as_str())));
    }
}
