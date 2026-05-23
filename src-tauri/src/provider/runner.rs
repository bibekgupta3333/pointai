use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};

use crate::error::{AppError, codes};
use crate::provider::sse;

use super::ProviderHttpRequest;

const POLL_INTERVAL_MS: u64 = 200;
const DEFAULT_TIMEOUT_SECS: u64 = 120;

/// Run an HTTP API provider with streaming support.
///
/// Spawns a reader thread for the HTTP response body; received chunks are
/// delivered to `on_chunk` on the calling thread via mpsc channel.
pub fn run_api_provider(
    request: ProviderHttpRequest,
    cancel_flag: Arc<AtomicBool>,
    timeout_secs: Option<u64>,
    on_chunk: &mut dyn FnMut(&str),
) -> Result<String, AppError> {
    let timeout = Duration::from_secs(timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS));
    let start = Instant::now();

    let client = reqwest::blocking::Client::builder()
        .timeout(timeout)
        .build()
        .map_err(|e| {
            AppError::new(codes::INTERNAL_ERROR)
                .message("Failed to create HTTP client")
                .debug(e.to_string())
        })?;

    let body_str = serde_json::to_string(&request.body).map_err(|e| {
        AppError::new(codes::INTERNAL_ERROR)
            .message("Failed to serialize request body")
            .debug(e.to_string())
    })?;

    let mut req = client.post(&request.url);

    for (name, value) in &request.headers {
        req = req.header(name.as_str(), value.as_str());
    }
    req = req.body(body_str);

    let response = req.send().map_err(|e| {
        if e.is_timeout() {
            AppError::new(codes::PROVIDER_TIMEOUT)
                .message(format!("HTTP request timed out after {}s", timeout.as_secs()))
                .recoverable(true)
        } else if e.is_connect() {
            AppError::new("NETWORK_ERROR")
                .message("Could not connect to provider API — check your internet connection")
                .recoverable(true)
                .debug(e.to_string())
        } else if let Some(status) = e.status() {
            AppError::new("API_ERROR")
                .message(format!("Provider returned HTTP {}", status))
                .recoverable(true)
        } else {
            AppError::new("API_ERROR")
                .message("Provider request failed")
                .recoverable(true)
                .debug(e.to_string())
        }
    })?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        let err_code = match status.as_u16() {
            401 => "CREDENTIAL_INVALID".to_string(),
            429 => "RATE_LIMITED".to_string(),
            _ => "API_ERROR".to_string(),
        };
        return Err(AppError::new(&err_code)
            .message(format!("Provider returned HTTP {}: {}", status, body))
            .recoverable(true));
    }

    // Read the SSE stream line by line on a reader thread
    let (tx, rx) = mpsc::channel::<Option<String>>();

    let reader_cancel = cancel_flag.clone();
    std::thread::spawn(move || {
        let reader = BufReader::new(response);
        for line_result in reader.lines() {
            if reader_cancel.load(Ordering::SeqCst) {
                let _ = tx.send(None);
                return;
            }
            match line_result {
                Ok(line) => {
                    // Extract text delta from SSE using provider-agnostic format
                    // We send the raw line and let the caller parse it
                    if tx.send(Some(line)).is_err() {
                        return;
                    }
                }
                Err(_) => {
                    let _ = tx.send(None);
                    return;
                }
            }
        }
        let _ = tx.send(None);
    });

    let mut full_output = String::new();
    let provider_id = request.extract_provider_id();

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            return Err(AppError::new(codes::CANCELLED)
                .message("Request was cancelled by user")
                .recoverable(true));
        }

        if start.elapsed() > timeout {
            return Err(AppError::new(codes::PROVIDER_TIMEOUT)
                .message(format!("Provider did not respond within {}s", timeout.as_secs()))
                .recoverable(true));
        }

        match rx.recv_timeout(Duration::from_millis(POLL_INTERVAL_MS)) {
            Ok(Some(line)) => {
                if let Some(delta) = sse::extract_delta(&provider_id, &line) {
                    on_chunk(&delta);
                    full_output.push_str(&delta);
                }
            }
            Ok(None) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }

    Ok(full_output)
}

impl ProviderHttpRequest {
    /// Extract a provider identifier from the request URL for SSE parsing.
    fn extract_provider_id(&self) -> String {
        if self.url.contains("openai.com") {
            "chatgpt".to_string()
        } else if self.url.contains("anthropic.com") {
            "claude".to_string()
        } else if self.url.contains("googleapis.com") || self.url.contains("generativelanguage") {
            "gemini".to_string()
        } else {
            "chatgpt".to_string()
        }
    }
}
