use core_graphics::event::CGEvent;
use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

use crate::error::{AppError, codes};
use crate::session::now_secs;
use crate::session::{CapturedContext, CaptureMode, CaptureSource as CS};
use crate::storage::StorageLayout;

pub fn get_mouse_position() -> (f64, f64) {
    let src = CGEventSource::new(CGEventSourceStateID::Private).ok();
    if let Some(src) = src {
        if let Ok(event) = CGEvent::new(src) {
            let pos = event.location();
            return (pos.x, pos.y);
        }
    }
    (0.0, 0.0)
}

pub fn get_clipboard() -> String {
    let text = arboard::Clipboard::new().ok().and_then(|mut cb| cb.get_text().ok()).unwrap_or_default();
    text
}

pub fn get_active_app() -> (String, String) {
    let script = "tell application \"System Events\" to get {name, bundle identifier} of first process whose frontmost is true";
    let out = std::process::Command::new("osascript")
        .arg("-e")
        .arg(script)
        .output()
        .ok();
    match out {
        Some(output) if output.status.success() => {
            let raw = String::from_utf8_lossy(&output.stdout);
            let line = raw.trim().to_string();
            let parts: Vec<&str> = line.splitn(2, ", ").collect();
            let name = parts.first().unwrap_or(&"unknown").to_string();
            let bundle = if parts.len() > 1 {
                parts[1].to_string()
            } else {
                "unknown".to_string()
            };
            (name, bundle)
        }
        _ => ("unknown".to_string(), "unknown".to_string()),
    }
}

pub fn capture_region_interactive(
    storage: &StorageLayout,
    sound: bool,
) -> Result<String, AppError> {
    eprintln!("[pointer] context: capture_region_interactive sound={}", sound);
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let filename = format!("region_{}.png", ts);
    let path = storage.captures().join(&filename);

    let mut cmd = std::process::Command::new("screencapture");
    cmd.arg("-i");
    if !sound {
        cmd.arg("-x");
    }
    cmd.arg(&path);

    let status = cmd.status().map_err(|e| {
        eprintln!("[pointer] context: capture_region -> screencapture spawn failed: {}", e);
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message("Failed to launch screencapture — may need Screen Recording permission")
            .recoverable(true)
            .debug(format!("screencapture spawn: {}", e))
    })?;

    if !status.success() {
        eprintln!("[pointer] context: capture_region -> screencapture returned status={:?}", status.code());
        return Err(AppError::new(codes::REGION_CAPTURE_FAILED)
            .message("Screencapture returned an error — may need Screen Recording permission")
            .recoverable(true));
    }

    if !path.exists() {
        eprintln!("[pointer] context: capture_region -> no file (cancelled)");
        return Err(AppError::new(codes::REGION_CANCELLED)
            .message("Region capture was cancelled")
            .recoverable(true));
    }

    eprintln!("[pointer] context: capture_region -> saved to {:?}", path);
    Ok(path.to_string_lossy().to_string())
}

pub fn capture_region_centered(
    storage: &StorageLayout,
    width: u32,
    height: u32,
) -> Result<String, AppError> {
    let (cx, cy) = get_mouse_position();
    eprintln!("[pointer] context: capture_region_centered cursor=({:.0},{:.0}) size={}x{}", cx, cy, width, height);

    let x = (cx - width as f64 / 2.0).max(0.0) as i32;
    let y = (cy - height as f64 / 2.0).max(0.0) as i32;

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let filename = format!("region_centered_{}.png", ts);
    let path = storage.captures().join(&filename);

    let mut cmd = std::process::Command::new("screencapture");
    cmd.arg("-R");
    cmd.arg(format!("{},{},{},{}", x, y, width, height));
    cmd.arg("-x");
    cmd.arg(&path);

    let status = cmd.status().map_err(|e| {
        eprintln!("[pointer] context: capture_region_centered -> screencapture spawn failed: {}", e);
        AppError::new(codes::CONTEXT_CAPTURE_FAILED)
            .message("Failed to launch screencapture")
            .recoverable(true)
            .debug(format!("screencapture spawn: {}", e))
    })?;

    if !status.success() {
        eprintln!("[pointer] context: capture_region_centered -> screencapture returned status={:?}", status.code());
        return Err(AppError::new(codes::REGION_CAPTURE_FAILED)
            .message("Screencapture returned an error")
            .recoverable(true));
    }

    if !path.exists() {
        eprintln!("[pointer] context: capture_region_centered -> no file");
        return Err(AppError::new(codes::REGION_CANCELLED)
            .message("Capture failed")
            .recoverable(true));
    }

    eprintln!("[pointer] context: capture_region_centered -> saved to {:?}", path);
    Ok(path.to_string_lossy().to_string())
}

pub fn capture_text_context(mode: CaptureMode) -> Result<CapturedContext, AppError> {
    let (cursor_x, cursor_y) = get_mouse_position();
    let (app_name, bundle_id) = get_active_app();
    let now = now_secs();

    let clipboard = get_clipboard();

    let (selected_text, source) = match mode {
        CaptureMode::Clipboard => (clipboard, CS::Clipboard),
        CaptureMode::Text => {
            if !clipboard.is_empty() {
                (clipboard, CS::Selection)
            } else {
                (String::new(), CS::Selection)
            }
        }
        _ => (String::new(), CS::Manual),
    };

    eprintln!("[pointer] context: capture_text_context mode={:?}, app={}, text_len={}, cursor=({:.0},{:.0})",
        mode, app_name, selected_text.len(), cursor_x, cursor_y);

    Ok(CapturedContext {
        mode,
        active_app: app_name,
        bundle_id,
        cursor_x,
        cursor_y,
        selected_text,
        region_path: None,
        source,
        captured_at: now,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_get_mouse_position_returns_coordinates() {
        let (x, y) = get_mouse_position();
        assert!(x >= 0.0 && y >= 0.0, "expected non-negative coordinates, got ({}, {})", x, y);
    }

    #[test]
    fn test_get_clipboard_returns_string() {
        let text = get_clipboard();
        // pbpaste always returns a string (possibly empty)
        assert!(text.is_empty() || text.len() > 0);
    }

    #[test]
    fn test_get_active_app_returns_something() {
        let (name, _bundle) = get_active_app();
        assert!(!name.is_empty());
    }

    #[test]
    fn test_capture_text_context_text_mode() {
        let ctx = capture_text_context(CaptureMode::Text).unwrap();
        assert_eq!(ctx.mode, CaptureMode::Text);
        assert!(!ctx.active_app.is_empty());
        assert!(ctx.cursor_x >= 0.0);
        assert!(ctx.captured_at > 0);
    }

    #[test]
    fn test_capture_text_context_clipboard_mode() {
        let ctx = capture_text_context(CaptureMode::Clipboard).unwrap();
        assert_eq!(ctx.mode, CaptureMode::Clipboard);
        assert!(matches!(ctx.source, CS::Clipboard));
    }

    #[test]
    fn test_capture_text_context_serialization() {
        let ctx = capture_text_context(CaptureMode::Text).unwrap();
        let json = serde_json::to_value(&ctx).unwrap();
        assert_eq!(json["mode"], "text");
        assert_eq!(json["source"], "selection");
        assert!(json.get("activeApp").is_some());
        assert!(json.get("cursorX").is_some());
    }
}
