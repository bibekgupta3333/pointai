use std::sync::mpsc;
use std::sync::Mutex;

use crate::accessibility::{AccessibilityEvent, AccessibilityProvider, SelectionBounds};
use crate::error::{AppError, codes};

pub struct AccessibilityState {
    pub provider: Box<dyn AccessibilityProvider>,
    pub event_tx: Mutex<Option<mpsc::Sender<AccessibilityEvent>>>,
}

impl AccessibilityState {
    pub fn new() -> Self {
        Self {
            provider: crate::accessibility::create_provider(),
            event_tx: Mutex::new(None),
        }
    }
}

#[tauri::command]
pub fn get_frontmost_pid(
    state: tauri::State<'_, AccessibilityState>,
) -> Result<i32, AppError> {
    state
        .provider
        .frontmost_pid()
        .ok_or_else(|| {
            AppError::new(codes::CONTEXT_CAPTURE_FAILED)
                .message("Could not determine frontmost application")
                .recoverable(true)
        })
}

#[tauri::command]
pub fn get_selected_text_cmd(
    state: tauri::State<'_, AccessibilityState>,
    pid: i32,
) -> Result<Option<String>, AppError> {
    state.provider.selected_text(pid).map_err(|e| {
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message(e)
            .recoverable(true)
    })
}

#[tauri::command]
pub fn replace_selected_text_cmd(
    state: tauri::State<'_, AccessibilityState>,
    pid: i32,
    text: String,
) -> Result<(), AppError> {
    state.provider.replace_selected_text(pid, &text).map_err(|e| {
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message(e)
            .recoverable(true)
    })
}

#[tauri::command]
pub fn check_accessibility_trusted(
    state: tauri::State<'_, AccessibilityState>,
) -> bool {
    state.provider.is_trusted()
}

#[tauri::command]
pub fn start_accessibility_monitoring(
    state: tauri::State<'_, AccessibilityState>,
) -> Result<(), AppError> {
    let (tx, _rx) = mpsc::channel();
    if let Ok(mut guard) = state.event_tx.lock() {
        *guard = Some(tx.clone());
    }
    state.provider.start_monitoring(tx).map_err(|e| {
        AppError::new("MONITORING_FAILED")
            .message(e)
            .recoverable(true)
    })
}

#[tauri::command]
pub fn stop_accessibility_monitoring(
    state: tauri::State<'_, AccessibilityState>,
) -> Result<(), AppError> {
    state.provider.stop_monitoring();
    if let Ok(mut guard) = state.event_tx.lock() {
        *guard = None;
    }
    Ok(())
}

#[tauri::command]
pub fn get_selection_bounds_cmd(
    state: tauri::State<'_, AccessibilityState>,
    pid: i32,
) -> Result<Option<SelectionBounds>, AppError> {
    state.provider.selection_bounds(pid).map_err(|e| {
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message(e)
            .recoverable(true)
    })
}
