use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::Arc;

use super::{AccessibilityEvent, AccessibilityProvider, SelectionBounds};

#[derive(Default)]
pub struct MockAccessibilityProvider {
    running: Arc<AtomicBool>,
    pub pid: i32,
    pub has_selected_text: bool,
    pub selected_text: String,
    pub bounds: Option<SelectionBounds>,
    pub replace_ok: bool,
    pub trusted: bool,
    pub is_secure: bool,
    pub emitted_events: Vec<AccessibilityEvent>,
}

impl MockAccessibilityProvider {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            pid: 12345,
            has_selected_text: true,
            selected_text: "Hello, world!".into(),
            bounds: Some(SelectionBounds {
                x: 100.0,
                y: 200.0,
                width: 80.0,
                height: 16.0,
            }),
            replace_ok: true,
            trusted: true,
            is_secure: false,
            emitted_events: Vec::new(),
        }
    }
}

impl AccessibilityProvider for MockAccessibilityProvider {
    fn frontmost_pid(&self) -> Option<i32> {
        Some(self.pid)
    }

    fn selected_text(&self, _pid: i32) -> Result<Option<String>, String> {
        if self.has_selected_text {
            Ok(Some(self.selected_text.clone()))
        } else {
            Ok(None)
        }
    }

    fn selection_bounds(&self, _pid: i32) -> Result<Option<SelectionBounds>, String> {
        Ok(self.bounds)
    }

    fn replace_selected_text(&self, _pid: i32, _text: &str) -> Result<(), String> {
        if self.replace_ok {
            Ok(())
        } else {
            Err("replace failed (mock)".into())
        }
    }

    fn is_trusted(&self) -> bool {
        self.trusted
    }

    fn start_monitoring(&self, _tx: mpsc::Sender<AccessibilityEvent>) -> Result<(), String> {
        self.running.store(true, Ordering::SeqCst);
        Ok(())
    }

    fn stop_monitoring(&self) {
        self.running.store(false, Ordering::SeqCst);
    }

    fn is_secure_field(&self, _pid: i32) -> Result<bool, String> {
        Ok(self.is_secure)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_mock_frontmost_pid() {
        let m = MockAccessibilityProvider::new();
        assert_eq!(m.frontmost_pid(), Some(12345));
    }

    #[test]
    fn test_mock_selected_text() {
        let m = MockAccessibilityProvider::new();
        let text = m.selected_text(0).unwrap();
        assert_eq!(text, Some("Hello, world!".into()));
    }

    #[test]
    fn test_mock_no_selection() {
        let m = MockAccessibilityProvider {
            has_selected_text: false,
            ..MockAccessibilityProvider::new()
        };
        assert!(m.selected_text(0).unwrap().is_none());
    }

    #[test]
    fn test_mock_selection_bounds() {
        let m = MockAccessibilityProvider::new();
        let bounds = m.selection_bounds(0).unwrap().unwrap();
        assert_eq!(bounds.x, 100.0);
        assert_eq!(bounds.y, 200.0);
        assert_eq!(bounds.width, 80.0);
        assert_eq!(bounds.height, 16.0);
    }

    #[test]
    fn test_mock_no_bounds() {
        let m = MockAccessibilityProvider {
            bounds: None,
            ..MockAccessibilityProvider::new()
        };
        assert!(m.selection_bounds(0).unwrap().is_none());
    }

    #[test]
    fn test_mock_replace_success() {
        let m = MockAccessibilityProvider::new();
        assert!(m.replace_selected_text(0, "replacement").is_ok());
    }

    #[test]
    fn test_mock_replace_failure() {
        let m = MockAccessibilityProvider {
            replace_ok: false,
            ..MockAccessibilityProvider::new()
        };
        assert!(m.replace_selected_text(0, "replacement").is_err());
    }

    #[test]
    fn test_mock_is_trusted() {
        let m = MockAccessibilityProvider::new();
        assert!(m.is_trusted());
    }

    #[test]
    fn test_mock_start_stop_monitoring() {
        let m = MockAccessibilityProvider::new();
        let (tx, _rx) = mpsc::channel();
        assert!(m.start_monitoring(tx).is_ok());
        assert!(m.running.load(Ordering::SeqCst));
        m.stop_monitoring();
        assert!(!m.running.load(Ordering::SeqCst));
    }
}
