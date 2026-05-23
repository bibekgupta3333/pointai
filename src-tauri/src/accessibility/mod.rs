#![allow(dead_code)]

pub mod commands;
pub mod macos;
pub mod mock;

use std::sync::mpsc;

#[derive(Debug, Clone, Copy, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone)]
pub enum AccessibilityEvent {
    MouseUp { x: f64, y: f64 },
    SelectionChanged { pid: i32, text: String },
    FocusChanged { pid: i32, app_name: String },
}

pub trait AccessibilityProvider: Send + Sync {
    fn frontmost_pid(&self) -> Option<i32>;
    fn selected_text(&self, pid: i32) -> Result<Option<String>, String>;
    fn selection_bounds(&self, pid: i32) -> Result<Option<SelectionBounds>, String>;
    fn replace_selected_text(&self, pid: i32, text: &str) -> Result<(), String>;
    fn is_trusted(&self) -> bool;
    fn start_monitoring(&self, tx: mpsc::Sender<AccessibilityEvent>) -> Result<(), String>;
    fn stop_monitoring(&self);
    fn is_secure_field(&self, pid: i32) -> Result<bool, String>;
    fn set_hotkey_cooldown(&self) {} // Default no-op for mock provider
}

pub fn create_provider() -> Box<dyn AccessibilityProvider> {
    Box::new(macos::MacAccessibilityProvider::new())
}
