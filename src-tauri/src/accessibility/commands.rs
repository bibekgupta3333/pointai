use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Instant;

use tauri::{AppHandle, Emitter};

use crate::accessibility::{AccessibilityEvent, AccessibilityProvider, SelectionBounds};
use crate::error::{AppError, codes};

pub struct AccessibilityState {
    pub provider: Box<dyn AccessibilityProvider>,
    pub event_tx: Mutex<Option<mpsc::Sender<AccessibilityEvent>>>,
    pub running: Arc<AtomicBool>,
}

impl AccessibilityState {
    pub fn new() -> Self {
        Self {
            provider: crate::accessibility::create_provider(),
            event_tx: Mutex::new(None),
            running: Arc::new(AtomicBool::new(false)),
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
    app_handle: AppHandle,
    state: tauri::State<'_, AccessibilityState>,
) -> Result<(), AppError> {
    if state.running.load(Ordering::SeqCst) {
        return Ok(()); // already running
    }
    state.running.store(true, Ordering::SeqCst);

    let (tx, rx) = mpsc::channel::<AccessibilityEvent>();
    if let Ok(mut guard) = state.event_tx.lock() {
        *guard = Some(tx.clone());
    }

    state.provider.start_monitoring(tx).map_err(|e| {
        state.running.store(false, Ordering::SeqCst);
        AppError::new("MONITORING_FAILED")
            .message(e)
            .recoverable(true)
    })?;

    eprintln!("[pointer] monitoring started, spawning event processor thread");

    // Spawn event processing thread
    let running = state.running.clone();
    let app_handle = app_handle.clone();
    std::thread::spawn(move || {
        let mut last_event = Instant::now();
        let debounce = std::time::Duration::from_millis(300);

        eprintln!("[pointer] event processor thread running");
        while running.load(Ordering::SeqCst) {
            match rx.recv_timeout(std::time::Duration::from_millis(500)) {
                Ok(event) => {
                    match event {
                        AccessibilityEvent::SelectionChanged { .. } | AccessibilityEvent::MouseUp { .. } => {
                            let now = Instant::now();
                            if now.duration_since(last_event) < debounce {
                                continue;
                            }
                            last_event = now;
                            // Emit event to frontend — frontend calls handle_text_selection on main thread
                            let _ = app_handle.emit("pointer://selection-detected", &());
                        }
                        _ => {}
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    continue;
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    break;
                }
            }
        }
    });

    Ok(())
}

#[tauri::command]
pub fn stop_accessibility_monitoring(
    state: tauri::State<'_, AccessibilityState>,
) -> Result<(), AppError> {
    state.running.store(false, Ordering::SeqCst);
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
