// ── Windows accessibility stub ──────────────────────────────────
// Full implementation requires winrt and windows-rs crates.
// This stub provides compile-time compatibility for cross-platform builds.

use std::sync::atomic::{AtomicBool, AtomicU64};
use std::sync::mpsc;
use std::sync::Arc;

use super::{AccessibilityEvent, AccessibilityProvider, SelectionBounds};

pub struct WindowsAccessibilityProvider {
    running: Arc<AtomicBool>,
    hotkey_cooldown: Arc<AtomicU64>,
}

impl Default for WindowsAccessibilityProvider {
    fn default() -> Self {
        Self::new()
    }
}

impl WindowsAccessibilityProvider {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            hotkey_cooldown: Arc::new(AtomicU64::new(0)),
        }
    }

    pub fn set_hotkey_cooldown(&self) {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        self.hotkey_cooldown.store(ts, std::sync::atomic::Ordering::SeqCst);
    }
}

impl AccessibilityProvider for WindowsAccessibilityProvider {
    fn frontmost_pid(&self) -> Option<i32> {
        None
    }

    fn selected_text(&self, _pid: i32) -> Result<Option<String>, String> {
        Ok(None)
    }

    fn selection_bounds(&self, _pid: i32) -> Result<Option<SelectionBounds>, String> {
        Ok(None)
    }

    fn replace_selected_text(&self, _pid: i32, _text: &str) -> Result<(), String> {
        Err("Windows: replace_selected_text not implemented".into())
    }

    fn is_trusted(&self) -> bool {
        true // Windows doesn't have AX permissions check
    }

    fn start_monitoring(&self, _tx: mpsc::Sender<AccessibilityEvent>) -> Result<(), String> {
        eprintln!("[pointer] windows: monitoring not implemented (requires WinRT UI Automation)");
        Ok(())
    }

    fn stop_monitoring(&self) {
        self.running.store(false, std::sync::atomic::Ordering::SeqCst);
    }

    fn is_secure_field(&self, _pid: i32) -> Result<bool, String> {
        Ok(false)
    }

    fn set_hotkey_cooldown(&self) {
        WindowsAccessibilityProvider::set_hotkey_cooldown(self);
    }
}
