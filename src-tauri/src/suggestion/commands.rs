use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize};
use std::sync::{Arc, Mutex};

use crate::accessibility;
use crate::error::{AppError, codes};

use super::{compute_suggestions, SuggestionRequest, SuggestionResponse};

const SUGGESTION_POPUP_LABEL: &str = "suggestion-popup";

/// Managed state for hotkey-triggered suggestion data.
/// Popup polls this on mount (avoids race condition with event emission).
pub struct SuggestionState {
    pub data: Arc<Mutex<Option<SuggestionResponse>>>,
}

impl SuggestionState {
    pub fn new() -> Self {
        Self { data: Arc::new(Mutex::new(None)) }
    }
    pub fn set(&self, response: SuggestionResponse) {
        if let Ok(mut guard) = self.data.lock() {
            *guard = Some(response);
        }
    }
    pub fn take(&self) -> Option<SuggestionResponse> {
        if let Ok(mut guard) = self.data.lock() {
            guard.take()
        } else {
            None
        }
    }
}

/// Get screen size from the main webview window, or a default.
fn screen_size(app_handle: &AppHandle) -> (f64, f64) {
    app_handle
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .map(|m| {
            let s = m.size();
            (s.width as f64, s.height as f64)
        })
        .unwrap_or((1440.0, 900.0))
}

/// Popup screen center fallback when selection bounds are unavailable.
fn fallback_bounds(app_handle: &AppHandle) -> crate::accessibility::SelectionBounds {
    let scr = screen_size(app_handle);
    crate::accessibility::SelectionBounds {
        x: scr.0 / 2.0 - 100.0,
        y: scr.1 / 2.0,
        width: 200.0,
        height: 20.0,
    }
}

/// Get position near cursor for the hotkey trigger popup.
fn cursor_position_bounds() -> Option<crate::accessibility::SelectionBounds> {
    let (x, y) = crate::context::get_mouse_position();
    if x > 0.0 && y > 0.0 {
        Some(crate::accessibility::SelectionBounds {
            x,
            y,
            width: 10.0,
            height: 10.0,
        })
    } else {
        None
    }
}

// ── Commands ────────────────────────────────────────────────────

/// Called when user selects text. Reads selection, classifies, opens popup.
#[tauri::command]
pub fn handle_text_selection(
    app_handle: AppHandle,
    state: tauri::State<'_, accessibility::commands::AccessibilityState>,
    suggestion_state: tauri::State<'_, SuggestionState>,
) -> Result<SuggestionResponse, AppError> {
    eprintln!("[pointer] suggestion: handle_text_selection");
    let pid = state
        .provider
        .frontmost_pid()
        .ok_or_else(|| {
            eprintln!("[pointer] suggestion: handle_text_selection -> no frontmost PID");
            AppError::new(codes::CONTEXT_CAPTURE_FAILED)
                .message("Could not determine frontmost app")
                .recoverable(true)
        })?;

    if state.provider.is_secure_field(pid).unwrap_or(false) {
        eprintln!("[pointer] suggestion: handle_text_selection -> secure field, suppressing");
        return Err(AppError::new("SECURE_FIELD")
            .message("Selection is in a password field — suggestion suppressed")
            .recoverable(true));
    }

    let text = state.provider.selected_text(pid).map_err(|e| {
        eprintln!("[pointer] suggestion: handle_text_selection -> selected_text error: {}", e);
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message(e)
            .recoverable(true)
    })?
    .ok_or_else(|| {
        eprintln!("[pointer] suggestion: handle_text_selection -> no text selected");
        AppError::new("NO_SELECTION")
            .message("No text selected")
            .recoverable(true)
    })?;

    eprintln!("[pointer] suggestion: handle_text_selection -> text({}b) from pid={}", text.len(), pid);

    let bounds = match state.provider.selection_bounds(pid) {
        Ok(Some(b)) => b,
        _ => fallback_bounds(&app_handle),
    };

    let request = SuggestionRequest {
        pid,
        selected_text: text,
        app_name: String::new(),
        selection_bounds: bounds,
    };

    let response = compute_suggestions(&request, screen_size(&app_handle));
    eprintln!("[pointer] suggestion: compute -> {} suggestions at ({:.0},{:.0})", response.suggestions.len(), response.popup_x, response.popup_y);

    let _ = show_suggestion_window(&app_handle, &response, &suggestion_state);

    Ok(response)
}

/// Called when user presses Option+Space. Uses Cmd+C clipboard to read text in ANY app.
#[tauri::command]
pub fn trigger_selection_via_clipboard(
    app_handle: AppHandle,
    state: tauri::State<'_, accessibility::commands::AccessibilityState>,
    suggestion_state: tauri::State<'_, SuggestionState>,
) -> Result<SuggestionResponse, AppError> {
    eprintln!("[pointer] suggestion: trigger_selection_via_clipboard");
    let pid = state.provider.frontmost_pid()
        .or_else(|| accessibility::macos::frontmost_pid_impl())
        .ok_or_else(|| {
            eprintln!("[pointer] suggestion: trigger -> no frontmost PID");
            AppError::new(codes::CONTEXT_CAPTURE_FAILED)
                .message("Could not determine frontmost app")
                .recoverable(true)
        })?;

    let text = state.provider.selected_text(pid).ok().flatten()
        .or_else(|| accessibility::macos::read_selected_text_via_clipboard())
        .ok_or_else(|| {
            eprintln!("[pointer] suggestion: trigger -> no text (AX+clipboard both failed)");
            AppError::new("NO_SELECTION")
                .message("No text selected or clipboard read failed")
                .recoverable(true)
        })?;

    eprintln!("[pointer] suggestion: trigger -> text({}b) from pid={}", text.len(), pid);

    let bounds = cursor_position_bounds()
        .or_else(|| {
            state
                .provider
                .selection_bounds(pid)
                .ok()
                .flatten()
        })
        .unwrap_or_else(|| fallback_bounds(&app_handle));

    let request = SuggestionRequest {
        pid,
        selected_text: text,
        app_name: String::new(),
        selection_bounds: bounds,
    };

    let response = compute_suggestions(&request, screen_size(&app_handle));
    eprintln!("[pointer] suggestion: trigger -> {} suggestions", response.suggestions.len());

    let _ = show_suggestion_window(&app_handle, &response, &suggestion_state);

    Ok(response)
}

/// IPC command — popup calls this on mount to get stored suggestion data.
#[tauri::command]
pub fn get_suggestion_data(
    state: tauri::State<'_, SuggestionState>,
) -> Result<Option<SuggestionResponse>, String> {
    let data = state.take();
    eprintln!("[pointer] suggestion: get_suggestion_data -> present={}", data.is_some());
    Ok(data)
}

/// Called when user clicks a suggestion chip.
#[tauri::command]
pub fn execute_suggestion(
    app_handle: AppHandle,
    state: tauri::State<'_, accessibility::commands::AccessibilityState>,
    pid: i32,
    prompt_template: String,
    selected_text: String,
    is_edit_action: bool,
) -> Result<(), AppError> {
    eprintln!("[pointer] suggestion: execute_suggestion pid={}, is_edit={}, template_len={}", pid, is_edit_action, prompt_template.len());
    let prompt = format!("{}{}", prompt_template, selected_text);

    if is_edit_action {
        let storage = crate::storage::StorageLayout::new();
        let settings = crate::settings::AppSettings::load(&storage)?;
        let provider_id = settings.active_provider.clone();
        let adapter = crate::provider::get_adapter(&provider_id).ok_or_else(|| {
            eprintln!("[pointer] suggestion: execute -> no adapter for {}", provider_id);
            AppError::new(codes::UNSUPPORTED_PROVIDER)
                .message(format!("Provider '{}' not available", provider_id))
                .recoverable(true)
        })?;

        let model = crate::provider::resolve_model(&provider_id, &settings.provider_models);
        eprintln!("[pointer] suggestion: execute -> provider={}, model={}, prompt_len={}", provider_id, model, prompt.len());
        let result = match adapter.kind() {
            crate::provider::ProviderKind::Cli => {
                let mut cmd = adapter.build_command(&prompt);
                let child = cmd.spawn().map_err(|e| {
                    eprintln!("[pointer] suggestion: execute -> spawn failed: {}", e);
                    AppError::new(codes::PROVIDER_SPAWN_FAILED)
                        .message(e.to_string())
                        .recoverable(true)
                })?;
                let cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                crate::provider::process::run_provider(child, cancel, Some(15), &mut |_| {})
            }
            crate::provider::ProviderKind::HttpApi => {
                let creds = crate::provider::credentials::CredentialsStore::new();
                let api_key = creds.get(&provider_id).ok_or_else(|| {
                    eprintln!("[pointer] suggestion: execute -> no API key for {}", provider_id);
                    AppError::new("CREDENTIAL_NOT_SET")
                        .message(format!("No API key for {}", provider_id))
                        .recoverable(true)
                })?;
                let request = adapter.build_chat_request(&prompt, &model, &api_key);
                let _cancel = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
                let (_tx, _rx) = std::sync::mpsc::channel::<String>();
                let client = reqwest::blocking::Client::builder()
                    .timeout(std::time::Duration::from_secs(15))
                    .build()
                    .map_err(|e| AppError::new("HTTP_ERROR").debug(e.to_string()))?;
                let body_str = serde_json::to_string(&request.body)
                    .map_err(|e| AppError::new("SERIALIZE_ERROR").debug(e.to_string()))?;
                let mut req = client.post(&request.url);
                for (name, value) in &request.headers {
                    req = req.header(name.as_str(), value.as_str());
                }
                req = req.body(body_str);
                let resp = req.send().map_err(|e| {
                    eprintln!("[pointer] suggestion: execute -> API error: {}", e);
                    AppError::new("API_ERROR").message(e.to_string()).recoverable(true)
                })?;
                if !resp.status().is_success() {
                    eprintln!("[pointer] suggestion: execute -> API returned {}", resp.status());
                    return Err(AppError::new("API_ERROR")
                        .message(format!("API returned {}", resp.status())).recoverable(true));
                }
                let body = resp.text().unwrap_or_default();
                Ok(body.trim().to_string())
            }
        };

        let new_text = result?.trim().to_string();
        eprintln!("[pointer] suggestion: execute -> provider returned {}b", new_text.len());
        if !new_text.is_empty() {
            state.provider.replace_selected_text(pid, &new_text).map_err(|e| {
                eprintln!("[pointer] suggestion: execute -> replace failed: {}", e);
                AppError::new("REPLACE_FAILED")
                    .message(e)
                    .recoverable(true)
            })?;
            eprintln!("[pointer] suggestion: execute -> text replaced in app");
        }

        let _ = hide_suggestion_window(&app_handle);

        let toast_msg = format!("Fixed {} words", new_text.split_whitespace().count());
        let _ = show_toast_window(&app_handle, &toast_msg);

        Ok(())
    } else {
        eprintln!("[pointer] suggestion: execute -> opening panel with prompt");
        let _ = app_handle.emit(
            crate::events::EVENT_STATE,
            &serde_json::json!({
                "action": "open_panel",
                "prompt": prompt,
            }),
        );
        let _ = hide_suggestion_window(&app_handle);
        Ok(())
    }
}

// ── Popup window management ─────────────────────────────────────

fn show_suggestion_window(app_handle: &AppHandle, response: &SuggestionResponse, state: &SuggestionState) -> Result<(), String> {
    eprintln!("[pointer] suggestion: show_popup at ({:.0},{:.0})", response.popup_x, response.popup_y);
    state.set(response.clone());

    let window = if let Some(w) = app_handle.get_webview_window(SUGGESTION_POPUP_LABEL) {
        eprintln!("[pointer] suggestion: show_popup -> reusing existing window");
        w
    } else {
        eprintln!("[pointer] suggestion: show_popup -> creating new window");
        let w = tauri::WebviewWindowBuilder::new(
            app_handle,
            SUGGESTION_POPUP_LABEL,
            tauri::WebviewUrl::App("index.html?mode=suggestion".into()),
        )
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .inner_size(POPUP_W, POPUP_H_INIT)
        .build()
        .map_err(|e| e.to_string())?;
        w
    };

    let _ = window.set_position(tauri::PhysicalPosition::new(
        response.popup_x as i32,
        response.popup_y as i32,
    ));
    let _ = window.set_size(tauri::PhysicalSize::new(POPUP_W as u32, POPUP_H_INIT as u32));
    let _ = window.show();
    let _ = window.set_focus();

    let _ = app_handle.emit(
        "pointer://suggestion-show",
        &serde_json::json!({
            "suggestions": response.suggestions,
            "selectedText": response.selected_text,
        }),
    );
    eprintln!("[pointer] suggestion: show_popup -> shown and event emitted");

    Ok(())
}

fn hide_suggestion_window(app_handle: &AppHandle) -> Result<(), String> {
    if let Some(window) = app_handle.get_webview_window(SUGGESTION_POPUP_LABEL) {
        let _ = window.hide();
        eprintln!("[pointer] suggestion: hide_popup");
    }
    Ok(())
}

// ── Toast window (Item 1: EditToast) ────────────────────────────

const TOAST_LABEL: &str = "edit-toast";
const TOAST_W: f64 = 200.0;
const TOAST_H: f64 = 36.0;

fn show_toast_window(app_handle: &AppHandle, message: &str) -> Result<(), String> {
    eprintln!("[pointer] toast: show -> {}", message);
    let window = if let Some(w) = app_handle.get_webview_window(TOAST_LABEL) {
        w
    } else {
        eprintln!("[pointer] toast: creating new window");
        let w = tauri::WebviewWindowBuilder::new(
            app_handle,
            TOAST_LABEL,
            tauri::WebviewUrl::App("index.html?mode=toast".into()),
        )
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .inner_size(TOAST_W, TOAST_H)
        .build()
        .map_err(|e| e.to_string())?;
        w
    };

    window.set_position(PhysicalPosition::new(TOAST_X, TOAST_Y)).ok();
    window.set_size(PhysicalSize::new(TOAST_W as u32, TOAST_H as u32)).ok();
    let _ = window.show();
    let _ = window.set_focus();

    let _ = app_handle.emit("pointer://edit-toast", &serde_json::json!({ "message": message }));
    Ok(())
}

#[allow(dead_code)]
fn hide_toast_window(app_handle: &AppHandle) {
    if let Some(w) = app_handle.get_webview_window(TOAST_LABEL) {
        let _ = w.hide();
    }
}

const POPUP_W: f64 = 420.0;
const POPUP_H_INIT: f64 = 50.0;
const TOAST_X: f64 = 24.0;
const TOAST_Y: f64 = 24.0;
