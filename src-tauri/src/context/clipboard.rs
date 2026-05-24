use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::AppHandle;
use tauri::Emitter;

const POLL_INTERVAL_MS: u64 = 400;
const MAX_CLIPBOARD_CHARS: usize = 4000;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardContextPayload {
    pub text: String,
    pub timestamp: u64,
    pub truncated: bool,
}

pub struct ClipboardPoller {
    running: Arc<AtomicBool>,
}

impl ClipboardPoller {
    pub fn start(app_handle: AppHandle) -> Self {
        let running = Arc::new(AtomicBool::new(true));
        let flag = running.clone();

        thread::spawn(move || {
            eprintln!("[pointer] clipboard: poller started");
            let mut last_text: Option<String> = None;

            while flag.load(Ordering::Relaxed) {
                let text = arboard::Clipboard::new()
                    .ok()
                    .and_then(|mut cb| cb.get_text().ok())
                    .unwrap_or_default();

                let is_new = last_text.as_ref().map_or(true, |prev| prev != &text);

                if !text.is_empty() && is_new {
                    let truncated = text.len() > MAX_CLIPBOARD_CHARS;
                    let display = if truncated {
                        format!("{}[truncated]", &text[..MAX_CLIPBOARD_CHARS])
                    } else {
                        text.clone()
                    };

                    let payload = ClipboardContextPayload {
                        text: display,
                        timestamp: std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .unwrap_or_default()
                            .as_millis() as u64,
                        truncated,
                    };

                    let _ = app_handle.emit("clipboard:context", payload);
                    eprintln!("[pointer] clipboard: emitted context, len={}, truncated={}", text.len(), truncated);
                    last_text = Some(text);
                }

                thread::sleep(Duration::from_millis(POLL_INTERVAL_MS));
            }

            eprintln!("[pointer] clipboard: poller stopped");
        });

        ClipboardPoller { running }
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::Relaxed);
    }
}
