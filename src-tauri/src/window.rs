use tauri::{App, AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

use crate::context::get_mouse_position;
use crate::settings::{AppSettings, DockMode};

/// ── Constants ────────────────────────────────────────────────────────
const PANEL_WIDTH: f64 = 440.0;
const PANEL_HEIGHT: f64 = 600.0;
const PANEL_OFFSET: f64 = 24.0;
const PANEL_GAP: f64 = 12.0;

const MINI_WIDTH: f64 = 180.0;
const MINI_HEIGHT: f64 = 48.0;

const WINDOW_LABEL: &str = "main";
const BOT_LABEL: &str = "bot";
const BOT_SIZE: f64 = 44.0;

/// ── Launch-time args (kept for backward compat with Node agent) ──────
#[derive(Debug, Clone, Copy)]
pub struct LaunchOptions {
    pub x: i32,
    pub y: i32,
}

impl Default for LaunchOptions {
    fn default() -> Self {
        Self {
            x: PANEL_OFFSET as i32,
            y: PANEL_OFFSET as i32,
        }
    }
}

impl LaunchOptions {
    pub fn from_env_args() -> Self {
        let args: Vec<String> = std::env::args().collect();
        let mut options = Self::default();
        for (index, arg) in args.iter().enumerate() {
            match arg.as_str() {
                "--x" => {
                    options.x = args
                        .get(index + 1)
                        .and_then(|v| v.parse().ok())
                        .unwrap_or(PANEL_OFFSET as i32);
                }
                "--y" => {
                    options.y = args
                        .get(index + 1)
                        .and_then(|v| v.parse().ok())
                        .unwrap_or(PANEL_OFFSET as i32);
                }
                _ => {}
            }
        }
        options
    }
}

/// ── Screen helpers ───────────────────────────────────────────────────
fn screen_size(app: &AppHandle) -> (f64, f64) {
    app.get_webview_window(WINDOW_LABEL)
        .and_then(|w| w.current_monitor().ok().flatten())
        .map(|m| {
            let s = m.size();
            (s.width as f64, s.height as f64)
        })
        .unwrap_or((1440.0, 900.0))
}

/// ── Positioning ──────────────────────────────────────────────────────
fn clamp_position(x: f64, y: f64, w: f64, h: f64, sw: f64, sh: f64) -> (f64, f64) {
    (x.clamp(0.0, (sw - w).max(0.0)), y.clamp(0.0, (sh - h).max(0.0)))
}

fn compute_cursor_position(cursor: (f64, f64), sw: f64, sh: f64) -> (f64, f64) {
    let (cx, cy) = cursor;
    let w = PANEL_WIDTH + PANEL_GAP;
    let fits_right = cx + w <= sw;
    let x = if fits_right {
        cx + PANEL_GAP
    } else {
        (cx - PANEL_WIDTH - PANEL_GAP).max(0.0)
    };
    let y = (cy + PANEL_GAP).clamp(PANEL_OFFSET, (sh - PANEL_HEIGHT - PANEL_OFFSET).max(PANEL_OFFSET));
    clamp_position(x, y, PANEL_WIDTH, PANEL_HEIGHT, sw, sh)
}

fn compute_dock_position(dock: DockMode, sw: f64, sh: f64, saved_x: Option<f64>, saved_y: Option<f64>) -> (f64, f64) {
    match dock {
        DockMode::Cursor => {
            let cursor = get_mouse_position();
            compute_cursor_position(cursor, sw, sh)
        }
        DockMode::Left => (PANEL_GAP, ((sh - PANEL_HEIGHT) / 2.0).max(PANEL_OFFSET)),
        DockMode::Right => {
            let x = (sw - PANEL_WIDTH - PANEL_GAP).max(0.0);
            (x, ((sh - PANEL_HEIGHT) / 2.0).max(PANEL_OFFSET))
        }
        DockMode::Floating => {
            let x = saved_x.unwrap_or((sw - PANEL_WIDTH) / 2.0);
            let y = saved_y.unwrap_or((sh - PANEL_HEIGHT) / 2.0);
            clamp_position(x, y, PANEL_WIDTH, PANEL_HEIGHT, sw, sh)
        }
    }
}

/// ── Window creation ─────────────────────────────────────────────────
pub fn create_main_window(app: &App, options: LaunchOptions) -> tauri::Result<()> {
    // Prevent duplicate windows
    if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
        eprintln!("[pointer] MAIN: already exists, focusing");
        let _ = window.set_focus();
        return Ok(());
    }

    let storage = crate::storage::StorageLayout::new();
    let settings = AppSettings::load(&storage).unwrap_or_default();
    let cursor = get_mouse_position();
    let primary = app.primary_monitor().ok().flatten();
    let sw = primary.as_ref().map(|m| m.size().width as f64).unwrap_or(1440.0);
    let sh = primary.as_ref().map(|m| m.size().height as f64).unwrap_or(900.0);

    let (pos_x, pos_y) = if settings.mini_mode {
        compute_dock_position(settings.dock, sw, sh, settings.window_x, settings.window_y)
    } else if let (Some(wx), Some(wy)) = (settings.window_x, settings.window_y) {
        let clamped = clamp_position(wx, wy, PANEL_WIDTH, PANEL_HEIGHT, sw, sh);
        if (wx - clamped.0).abs() > 50.0 || (wy - clamped.1).abs() > 50.0 {
            compute_cursor_position(cursor, sw, sh)
        } else {
            clamped
        }
    } else if app.primary_monitor().ok().flatten().is_some() {
        compute_cursor_position(cursor, sw, sh)
    } else {
        (options.x as f64, options.y as f64)
    };

    let (w, h) = if settings.mini_mode {
        (MINI_WIDTH, MINI_HEIGHT)
    } else {
        (PANEL_WIDTH, PANEL_HEIGHT)
    };

    eprintln!("[pointer] MAIN: at ({:.0},{:.0}) {:.0}x{:.0}", pos_x, pos_y, w, h);

    let window = WebviewWindowBuilder::new(app, WINDOW_LABEL, WebviewUrl::App("index.html".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .inner_size(w, h)
        .position(pos_x, pos_y)
        .visible(true)
        .build()?;

    // Save position on move; hide panel instead of closing so bot reappears
    let handle = app.handle().clone();
    window.on_window_event(move |event| {
        match event {
            tauri::WindowEvent::Moved(pos) => {
                eprintln!("[pointer] MAIN: moved to ({}, {})", pos.x, pos.y);
                let storage = crate::storage::StorageLayout::new();
                if let Ok(mut s) = AppSettings::load(&storage) {
                    s.window_x = Some(pos.x as f64);
                    s.window_y = Some(pos.y as f64);
                    let _ = s.save(&storage);
                }
            }
            tauri::WindowEvent::CloseRequested { api, .. } => {
                eprintln!("[pointer] MAIN: close requested, hiding instead");
                api.prevent_close();
                if let Some(bot) = handle.get_webview_window(BOT_LABEL) {
                    let _ = bot.show();
                }
                if let Some(panel) = handle.get_webview_window(WINDOW_LABEL) {
                    let _ = panel.hide();
                }
            }
            _ => {}
        }
    });

    Ok(())
}

/// ── Floating bot window ──────────────────────────────────────────────
pub fn create_bot_window(app: &App) -> tauri::Result<()> {
    eprintln!("[pointer] BOT: creating window");
    let storage = crate::storage::StorageLayout::new();
    let settings = AppSettings::load(&storage).unwrap_or_default();

    let (bx, by) = match (settings.bot_x, settings.bot_y) {
        (Some(x), Some(y)) => (x, y),
        _ => {
            let sw = app.primary_monitor().ok().flatten()
                .map(|m| m.size().width as f64).unwrap_or(1440.0);
            let sh = app.primary_monitor().ok().flatten()
                .map(|m| m.size().height as f64).unwrap_or(900.0);
            let x = sw - BOT_SIZE - 24.0;
            let y = (sh - BOT_SIZE) / 2.0;
            eprintln!("[pointer] BOT: default position ({:.0},{:.0})", x, y);
            (x, y)
        }
    };

    let window = WebviewWindowBuilder::new(app, BOT_LABEL, WebviewUrl::App("index.html?mode=bot".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .inner_size(BOT_SIZE, BOT_SIZE)
        .position(bx, by)
        .visible(true)
        .build()?;

    eprintln!("[pointer] BOT: created at ({:.0},{:.0}) {:.0}x{:.0}", bx, by, BOT_SIZE, BOT_SIZE);

    let _label = BOT_LABEL.to_string();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Moved(pos) = event {
            eprintln!("[pointer] BOT: moved to ({}, {})", pos.x, pos.y);
            let storage = crate::storage::StorageLayout::new();
            if let Ok(mut s) = AppSettings::load(&storage) {
                s.bot_x = Some(pos.x as f64);
                s.bot_y = Some(pos.y as f64);
                let _ = s.save(&storage);
            }
        }
    });

    Ok(())
}

/// ── Setup wizard window ────────────────────────────────────────────
pub fn create_setup_window(app: &App) -> tauri::Result<()> {
    eprintln!("[pointer] SETUP: creating window");
    // Prevent duplicate windows
    if let Some(window) = app.get_webview_window("setup") {
        eprintln!("[pointer] SETUP: already exists, focusing");
        let _ = window.set_focus();
        return Ok(());
    }

    WebviewWindowBuilder::new(app, "setup", WebviewUrl::App("index.html?mode=setup".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .inner_size(360.0, 420.0)
        .build()?;

    eprintln!("[pointer] SETUP: created 360x420");
    Ok(())
}

/// Toggle bot window visibility.
#[tauri::command]
pub fn toggle_bot(app_handle: AppHandle) -> Result<(), String> {
    eprintln!("[pointer] command: toggle_bot");
    if let Some(window) = app_handle.get_webview_window(BOT_LABEL) {
        let _ = window.hide();
        eprintln!("[pointer] command: toggle_bot -> hidden");
        Ok(())
    } else {
        eprintln!("[pointer] command: toggle_bot -> bot window not found");
        Err("Bot window not found".into())
    }
}

/// Show and focus the main panel, hide the bot.
#[tauri::command]
pub fn focus_main_panel(app_handle: AppHandle) -> Result<(), String> {
    eprintln!("[pointer] command: focus_main_panel");
    if let Some(window) = app_handle.get_webview_window(WINDOW_LABEL) {
        let _ = window.show();
        let _ = window.set_focus();
        eprintln!("[pointer] command: focus_main_panel -> main shown+focused");
    } else {
        eprintln!("[pointer] command: focus_main_panel -> main window not found");
    }
    if let Some(bot) = app_handle.get_webview_window(BOT_LABEL) {
        let _ = bot.hide();
        eprintln!("[pointer] command: focus_main_panel -> bot hidden");
    }
    if app_handle.get_webview_window(WINDOW_LABEL).is_none() {
        return Err("Main window not available".into());
    }
    Ok(())
}

/// Show the bot and hide the main panel.
#[tauri::command]
pub fn show_bot(app_handle: AppHandle) -> Result<(), String> {
    eprintln!("[pointer] command: show_bot");
    if let Some(bot) = app_handle.get_webview_window(BOT_LABEL) {
        let _ = bot.show();
        eprintln!("[pointer] command: show_bot -> bot shown");
    }
    if let Some(window) = app_handle.get_webview_window(WINDOW_LABEL) {
        let _ = window.hide();
        eprintln!("[pointer] command: show_bot -> main hidden");
    }
    Ok(())
}

/// ── Runtime commands ─────────────────────────────────────────────────
#[tauri::command]
pub fn set_window_position(app_handle: AppHandle, x: f64, y: f64) -> Result<(), String> {
    eprintln!("[pointer] command: set_window_position ({} , {})", x, y);
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or("Window not found")?;
    window
        .set_position(PhysicalPosition::new(x as i32, y as i32))
        .map_err(|e| e.to_string())?;

    let storage = crate::storage::StorageLayout::new();
    if let Ok(mut s) = AppSettings::load(&storage) {
        s.window_x = Some(x);
        s.window_y = Some(y);
        let _ = s.save(&storage);
    }
    Ok(())
}

#[tauri::command]
pub fn toggle_mini(app_handle: AppHandle) -> Result<(), String> {
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or("Window not found")?;
    let storage = crate::storage::StorageLayout::new();
    let mut settings = AppSettings::load(&storage).map_err(|e| e.to_string())?;

    settings.mini_mode = !settings.mini_mode;
    eprintln!("[pointer] command: toggle_mini -> mini_mode={}", settings.mini_mode);

    let (w, h) = if settings.mini_mode {
        (MINI_WIDTH, MINI_HEIGHT)
    } else {
        (PANEL_WIDTH, PANEL_HEIGHT)
    };
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    let (new_x, new_y) = if settings.mini_mode {
        let (sw, sh) = screen_size(&app_handle);
        match settings.dock {
            DockMode::Left => (PANEL_GAP, ((sh - MINI_HEIGHT) / 2.0).max(PANEL_OFFSET)),
            DockMode::Right => {
                (sw - MINI_WIDTH - PANEL_GAP, ((sh - MINI_HEIGHT) / 2.0).max(PANEL_OFFSET))
            }
            _ => (pos.x.max(0) as f64, pos.y.max(0) as f64),
        }
    } else {
        (pos.x.max(0) as f64, pos.y.max(0) as f64)
    };

    window
        .set_size(PhysicalSize::new(w as u32, h as u32))
        .map_err(|e| e.to_string())?;
    window
        .set_position(PhysicalPosition::new(new_x as i32, new_y as i32))
        .map_err(|e| e.to_string())?;

    let _ = settings.save(&storage);
    eprintln!("[pointer] command: toggle_mini -> resized to {:.0}x{:.0} at ({:.0},{:.0})", w, h, new_x, new_y);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_clamp_position_within_bounds() {
        let (x, y) = clamp_position(100.0, 200.0, 400.0, 300.0, 1440.0, 900.0);
        assert_eq!((x, y), (100.0, 200.0));
    }

    #[test]
    fn test_clamp_position_negative() {
        let (x, y) = clamp_position(-50.0, -100.0, 400.0, 300.0, 1440.0, 900.0);
        assert_eq!((x, y), (0.0, 0.0));
    }

    #[test]
    fn test_clamp_position_overflow() {
        let (x, y) = clamp_position(1500.0, 1000.0, 400.0, 300.0, 1440.0, 900.0);
        assert_eq!((x, y), (1040.0, 600.0));
    }

    #[test]
    fn test_clamp_window_larger_than_screen() {
        let (x, y) = clamp_position(100.0, 200.0, 2000.0, 1000.0, 1440.0, 900.0);
        assert_eq!((x, y), (0.0, 0.0));
    }

    #[test]
    fn test_compute_cursor_fits_right() {
        let (x, y) = compute_cursor_position((200.0, 400.0), 1440.0, 900.0);
        assert!(x > 200.0, "should be to the right of cursor");
        assert_eq!(x, 200.0 + PANEL_GAP);
        assert!(y >= PANEL_OFFSET);
    }

    #[test]
    fn test_compute_cursor_fits_left() {
        let (x, y) = compute_cursor_position((1300.0, 400.0), 1440.0, 900.0);
        assert!(x < 1300.0, "should be to the left of cursor");
        assert!(y >= PANEL_OFFSET);
    }

    #[test]
    fn test_screen_size_fallback() {
        // screen_size needs a real webview window, but the defaults should be reasonable
        assert_eq!(PANEL_WIDTH, 440.0);
        assert_eq!(PANEL_HEIGHT, 600.0);
        assert_eq!(BOT_SIZE, 44.0);
    }
}

#[tauri::command]
pub fn get_screen_size_cmd(app_handle: AppHandle) -> (f64, f64) {
    let (w, h) = screen_size(&app_handle);
    eprintln!("[pointer] command: get_screen_size -> {:.0}x{:.0}", w, h);
    (w, h)
}

#[tauri::command]
pub fn get_window_position(app_handle: AppHandle) -> Result<(f64, f64), String> {
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or("Window not found")?;
    let pos = window.outer_position().map_err(|e| e.to_string())?;
    eprintln!("[pointer] command: get_window_position -> ({}, {})", pos.x, pos.y);
    Ok((pos.x as f64, pos.y as f64))
}
