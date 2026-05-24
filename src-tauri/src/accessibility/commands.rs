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
    let pid = state.provider.frontmost_pid();
    eprintln!("[pointer] command: get_frontmost_pid -> {:?}", pid);
    pid.ok_or_else(|| {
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
    let result = state.provider.selected_text(pid).map_err(|e| {
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message(e)
            .recoverable(true)
    });
    if let Ok(Some(ref t)) = result {
        eprintln!("[pointer] command: get_selected_text pid={} -> {}b", pid, t.len());
    } else {
        eprintln!("[pointer] command: get_selected_text pid={} -> none/error", pid);
    }
    result
}

#[tauri::command]
pub fn replace_selected_text_cmd(
    state: tauri::State<'_, AccessibilityState>,
    pid: i32,
    text: String,
) -> Result<(), AppError> {
    eprintln!("[pointer] command: replace_selected_text pid={}, text_len={}", pid, text.len());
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
    let trusted = state.provider.is_trusted();
    eprintln!("[pointer] command: check_accessibility_trusted -> {}", trusted);
    trusted
}

#[tauri::command]
pub fn start_accessibility_monitoring(
    app_handle: AppHandle,
    state: tauri::State<'_, AccessibilityState>,
) -> Result<(), AppError> {
    if state.running.load(Ordering::SeqCst) {
        eprintln!("[pointer] monitoring: already running");
        return Ok(());
    }
    eprintln!("[pointer] monitoring: starting");
    state.running.store(true, Ordering::SeqCst);

    let (tx, rx) = mpsc::channel::<AccessibilityEvent>();
    if let Ok(mut guard) = state.event_tx.lock() {
        *guard = Some(tx.clone());
    }

    state.provider.start_monitoring(tx).map_err(|e| {
        eprintln!("[pointer] monitoring: start failed: {}", e);
        state.running.store(false, Ordering::SeqCst);
        AppError::new("MONITORING_FAILED")
            .message(e)
            .recoverable(true)
    })?;

    eprintln!("[pointer] monitoring: spawned event processor thread");

    let mouse_handle = app_handle.clone();
    let running = state.running.clone();
    let app_handle_clone = app_handle.clone();
    std::thread::spawn(move || {
        let mut last_event = Instant::now();
        let debounce = std::time::Duration::from_millis(300);

        eprintln!("[pointer] monitoring: event processor running");
        while running.load(Ordering::SeqCst) {
            match rx.recv_timeout(std::time::Duration::from_millis(500)) {
                Ok(event) => {
                    match event {
                        AccessibilityEvent::SelectionChanged { pid, text } => {
                            eprintln!("[pointer] monitoring: event SelectionChanged pid={}, text_len={}", pid, text.len());
                            let now = Instant::now();
                            if now.duration_since(last_event) < debounce {
                                eprintln!("[pointer] monitoring: debounced SelectionChanged");
                                continue;
                            }
                            last_event = now;
                            let _ = app_handle_clone.emit("pointer://selection-detected", &());
                            eprintln!("[pointer] monitoring: emitted pointer://selection-detected");
                        }
                        AccessibilityEvent::MouseUp { x, y } => {
                            let now = Instant::now();
                            if now.duration_since(last_event) < debounce {
                                continue;
                            }
                            last_event = now;
                            let _ = app_handle_clone.emit("pointer://selection-detected", &());
                        }
                        _ => {}
                    }
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    continue;
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    eprintln!("[pointer] monitoring: channel disconnected, stopping");
                    break;
                }
            }
        }
        eprintln!("[pointer] monitoring: event processor exiting");
    });

    // Start mouse monitor (wiggle + right-click hold)
    let mouse_running = state.running.clone();
    let settings = match crate::settings::AppSettings::load(&crate::storage::StorageLayout::new()) {
        Ok(s) => s,
        Err(_) => {
            eprintln!("[pointer] monitoring: using default trigger config");
            crate::settings::AppSettings::default()
        }
    };
    let wiggle = settings.wiggle_sensitivity;
    let right_click = settings.right_click_delay_ms;
    crate::accessibility::macos::start_mouse_monitor(mouse_running, mouse_handle, wiggle, right_click);
    eprintln!("[pointer] monitoring: mouse monitor started (wiggle_sensitivity={}, right_click_delay={}ms)", wiggle, right_click);

    // Start cursor position broadcasting (30Hz)
    let cursor_running = state.running.clone();
    let cursor_handle = app_handle.clone();
    std::thread::spawn(move || {
        while cursor_running.load(Ordering::SeqCst) {
            let (x, y) = crate::context::get_mouse_position();
            let _ = cursor_handle.emit("cursor:position", &serde_json::json!({ "x": x, "y": y }));
            std::thread::sleep(std::time::Duration::from_millis(33)); // ~30Hz
        }
    });
    eprintln!("[pointer] monitoring: cursor position broadcasting started (30Hz)");
    Ok(())

}

#[tauri::command]
pub fn stop_accessibility_monitoring(
    state: tauri::State<'_, AccessibilityState>,
) -> Result<(), AppError> {
    eprintln!("[pointer] command: stop_accessibility_monitoring");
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
    let result = state.provider.selection_bounds(pid).map_err(|e| {
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message(e)
            .recoverable(true)
    });
    if let Ok(Some(ref b)) = result {
        eprintln!("[pointer] command: get_selection_bounds pid={} -> ({:.0},{:.0} {:.0}x{:.0})", pid, b.x, b.y, b.width, b.height);
    }
    result
}
