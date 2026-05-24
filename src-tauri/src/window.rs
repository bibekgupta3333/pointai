use tauri::{App, AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};

use crate::context::get_mouse_position;
use crate::error::{AppError, codes};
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

/// ── Monitor coordinate helpers ───────────────────────────────────────

/// Bundles a monitor's origin (global) + size so callers can convert
/// between monitor-local and global coordinate spaces.
#[derive(Debug, Clone, Copy)]
struct MonitorFrame {
    origin_x: f64,
    origin_y: f64,
    width: f64,
    height: f64,
}

impl MonitorFrame {
    fn from_monitor(m: &Monitor) -> Self {
        let pos = m.position();
        let size = m.size();
        Self {
            origin_x: pos.x as f64,
            origin_y: pos.y as f64,
            width: size.width as f64,
            height: size.height as f64,
        }
    }

    fn local_to_global(&self, local: (f64, f64)) -> (f64, f64) {
        (local.0 + self.origin_x, local.1 + self.origin_y)
    }

    fn global_to_local(&self, global: (f64, f64)) -> (f64, f64) {
        (global.0 - self.origin_x, global.1 - self.origin_y)
    }
}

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

/// ── Monitor helpers ──────────────────────────────────────────────────

/// Size of the monitor the *main window* is currently on.
///
/// When the window does not exist yet (early startup) we fall back to the
/// cursor's monitor so callers like `get_screen_size_cmd` work correctly
/// before window creation.
fn screen_size(app: &AppHandle) -> (f64, f64) {
    let from_window = app
        .get_webview_window(WINDOW_LABEL)
        .and_then(|w| w.current_monitor().ok().flatten())
        .map(|m| {
            let s = m.size();
            (s.width as f64, s.height as f64)
        });
    if let Some(size) = from_window {
        return size;
    }
    // No window — use the cursor's monitor as fallback instead of
    // hardcoded 1440×900.
    monitor_for_cursor(app, get_mouse_position())
        .and_then(|m| {
            let s = m.size();
            Some((s.width as f64, s.height as f64))
        })
        .unwrap_or((1440.0, 900.0))
}

/// Find the monitor containing the given cursor position (global coords).
///
/// We take the cursor explicitly rather than calling `get_mouse_position()`
/// internally so callers that already queried the cursor don't pay for a
/// second FFI call and can't get a TOCTOU race.
fn monitor_for_cursor(app: &AppHandle, cursor_global: (f64, f64)) -> Option<Monitor> {
    let (cx, cy) = cursor_global;
    let monitors = app.available_monitors().ok()?;
    let found = monitors.into_iter().find(|m| {
        let pos = m.position();
        let size = m.size();
        let mx = pos.x as f64;
        let my = pos.y as f64;
        cx >= mx
            && cx < mx + size.width as f64
            && cy >= my
            && cy < my + size.height as f64
    });
    eprintln!(
        "[pointer] window: monitor_for_cursor cursor=({:.0},{:.0}) -> {}",
        cx,
        cy,
        found.as_ref().map(|_| "found").unwrap_or("primary_fallback")
    );
    found
}

/// Resolve the best monitor for placement and return it together with
/// its `MonitorFrame`.  Never panics (fallback to primary or 1440×900).
fn resolve_target_monitor(app: &AppHandle, cursor_global: (f64, f64)) -> (Option<Monitor>, MonitorFrame) {
    let mon = monitor_for_cursor(app, cursor_global)
        .or_else(|| app.primary_monitor().ok().flatten());
    let mf = mon
        .as_ref()
        .map(|m| MonitorFrame::from_monitor(m))
        .unwrap_or_else(|| MonitorFrame {
            origin_x: 0.0,
            origin_y: 0.0,
            width: 1440.0,
            height: 900.0,
        });
    (mon, mf)
}

/// ── Positioning (ALL coordinates are monitor‑local) ──────────────────

fn clamp_position(x: f64, y: f64, w: f64, h: f64, sw: f64, sh: f64) -> (f64, f64) {
    (x.clamp(0.0, (sw - w).max(0.0)), y.clamp(0.0, (sh - h).max(0.0)))
}

/// Given a cursor position **local to the monitor** and the monitor size,
/// return the top‑left of the panel **in the same local space**.
fn compute_cursor_position(cursor_local: (f64, f64), sw: f64, sh: f64) -> (f64, f64) {
    let (cx, cy) = cursor_local;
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

/// Compute dock-mode panel position in **monitor‑local** coordinates.
///
/// Parameters:
///   - `mf`              — the target monitor's frame (origin + size)
///   - `cursor_global`   — current cursor in **global** coords (needed for
///                          `Cursor` dock mode); ignored for other modes
///   - `saved_x, saved_y` — previously saved panel position **in monitor‑
///                           local coords** (caller must convert global→local
///                           before passing)
fn compute_dock_position(
    dock: DockMode,
    mf: &MonitorFrame,
    cursor_global: (f64, f64),
    saved_x: Option<f64>,
    saved_y: Option<f64>,
) -> (f64, f64) {
    let sw = mf.width;
    let sh = mf.height;
    match dock {
        DockMode::Cursor => {
            let local = mf.global_to_local(cursor_global);
            compute_cursor_position(local, sw, sh)
        }
        DockMode::Left => (PANEL_GAP, ((sh - PANEL_HEIGHT) / 2.0).max(PANEL_OFFSET)),
        DockMode::Right => {
            let x = (sw - PANEL_WIDTH - PANEL_GAP).max(0.0);
            (x, ((sh - PANEL_HEIGHT) / 2.0).max(PANEL_OFFSET))
        }
        DockMode::Floating => {
            let lx = saved_x.unwrap_or((sw - PANEL_WIDTH) / 2.0);
            let ly = saved_y.unwrap_or((sh - PANEL_HEIGHT) / 2.0);
            clamp_position(lx, ly, PANEL_WIDTH, PANEL_HEIGHT, sw, sh)
        }
    }
}

/// ── Window creation ─────────────────────────────────────────────────
pub fn create_main_window(app: &App, options: LaunchOptions) -> tauri::Result<()> {
    if let Some(window) = app.get_webview_window(WINDOW_LABEL) {
        eprintln!("[pointer] MAIN: already exists, focusing");
        let _ = window.set_focus();
        return Ok(());
    }

    let storage = crate::storage::StorageLayout::new();
    let settings = AppSettings::load(&storage).unwrap_or_default();
    let cursor_global = get_mouse_position();

    let (mon, mf) = resolve_target_monitor(app.handle(), cursor_global);

    eprintln!(
        "[pointer] MAIN: cursor=({:.0},{:.0}), monitor_origin=({:.0},{:.0}) size={:.0}x{:.0}",
        cursor_global.0, cursor_global.1, mf.origin_x, mf.origin_y, mf.width, mf.height
    );

    // Convert saved positions from global → monitor‑local.
    let saved_local_x = settings.window_x.map(|x| x - mf.origin_x);
    let saved_local_y = settings.window_y.map(|y| y - mf.origin_y);

    let (pos_local_x, pos_local_y) = if settings.mini_mode {
        compute_dock_position(settings.dock, &mf, cursor_global, saved_local_x, saved_local_y)
    } else if let (Some(wx_local), Some(wy_local)) = (saved_local_x, saved_local_y) {
        let clamped = clamp_position(wx_local, wy_local, PANEL_WIDTH, PANEL_HEIGHT, mf.width, mf.height);
        // If the saved position is nowhere near the clamped position, the
        // monitor layout probably changed (e.g. external display unplugged).
        if (wx_local - clamped.0).abs() > 50.0 || (wy_local - clamped.1).abs() > 50.0 {
            let local_cursor = mf.global_to_local(cursor_global);
            compute_cursor_position(local_cursor, mf.width, mf.height)
        } else {
            clamped
        }
    } else if mon.is_some() {
        let local_cursor = mf.global_to_local(cursor_global);
        compute_cursor_position(local_cursor, mf.width, mf.height)
    } else {
        (options.x as f64, options.y as f64)
    };

    let pos_global = mf.local_to_global((pos_local_x, pos_local_y));
    let (w, h) = if settings.mini_mode {
        (MINI_WIDTH, MINI_HEIGHT)
    } else {
        (PANEL_WIDTH, PANEL_HEIGHT)
    };

    eprintln!(
        "[pointer] MAIN: at global=({:.0},{:.0}) local=({:.0},{:.0}) {:.0}x{:.0}",
        pos_global.0, pos_global.1, pos_local_x, pos_local_y, w, h
    );

    let window = WebviewWindowBuilder::new(app, WINDOW_LABEL, WebviewUrl::App("index.html".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .inner_size(w, h)
        .position(pos_global.0, pos_global.1)
        .visible(true)
        .build()?;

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

    let (bx_global, by_global) = match (settings.bot_x, settings.bot_y) {
        (Some(x), Some(y)) => (x, y),
        _ => {
            let cursor_global = get_mouse_position();
            let (_mon, mf) = resolve_target_monitor(app.handle(), cursor_global);
            let local_x = mf.width - BOT_SIZE - 24.0;
            let local_y = (mf.height - BOT_SIZE) / 2.0;
            let global = mf.local_to_global((local_x, local_y));
            eprintln!(
                "[pointer] BOT: default local=({:.0},{:.0}) global=({:.0},{:.0}) monitor={:.0}x{:.0}",
                local_x, local_y, global.0, global.1, mf.width, mf.height
            );
            global
        }
    };

    eprintln!("[pointer] BOT: at global=({:.0},{:.0})", bx_global, by_global);

    let window = WebviewWindowBuilder::new(app, BOT_LABEL, WebviewUrl::App("index.html?mode=bot".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(false)
        .inner_size(BOT_SIZE, BOT_SIZE)
        .position(bx_global, by_global)
        .visible(true)
        .build()?;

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
    if let Some(window) = app.get_webview_window("setup") {
        eprintln!("[pointer] SETUP: already exists, focusing");
        let _ = window.set_focus();
        return Ok(());
    }

    let cursor_global = get_mouse_position();
    let (_mon, mf) = resolve_target_monitor(app.handle(), cursor_global);
    let local_pos = ((mf.width - 360.0) / 2.0, (mf.height - 420.0) / 2.0);
    let global_pos = mf.local_to_global(local_pos);

    eprintln!("[pointer] SETUP: at global=({:.0},{:.0})", global_pos.0, global_pos.1);

    WebviewWindowBuilder::new(app, "setup", WebviewUrl::App("index.html?mode=setup".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .inner_size(360.0, 420.0)
        .position(global_pos.0, global_pos.1)
        .build()?;

    eprintln!("[pointer] SETUP: created 360x420");
    Ok(())
}

/// Toggle bot window visibility.
#[tauri::command]
pub fn toggle_bot(app_handle: AppHandle) -> Result<(), AppError> {
    eprintln!("[pointer] command: toggle_bot");
    if let Some(window) = app_handle.get_webview_window(BOT_LABEL) {
        let _ = window.hide();
        eprintln!("[pointer] command: toggle_bot -> hidden");
        Ok(())
    } else {
        eprintln!("[pointer] command: toggle_bot -> bot window not found");
        Err(AppError::new(codes::WINDOW_NOT_FOUND).message("Bot window not found").recoverable(true))
    }
}

/// Show and focus the main panel, hide the bot.
#[tauri::command]
pub fn focus_main_panel(app_handle: AppHandle) -> Result<(), AppError> {
    eprintln!("[pointer] command: focus_main_panel");
    if let Some(window) = app_handle.get_webview_window(WINDOW_LABEL) {
        let _ = window.show();
        let _ = window.set_focus();
        eprintln!("[pointer] command: focus_main_panel -> main shown+focused");
    } else {
        eprintln!("[pointer] command: focus_main_panel -> main window not found");
        return Err(AppError::new(codes::WINDOW_NOT_FOUND).message("Main window not available").recoverable(true));
    }
    if let Some(bot) = app_handle.get_webview_window(BOT_LABEL) {
        let _ = bot.hide();
        eprintln!("[pointer] command: focus_main_panel -> bot hidden");
    }
    Ok(())
}

/// Show the bot and hide the main panel.
#[tauri::command]
pub fn show_bot(app_handle: AppHandle) -> Result<(), AppError> {
    eprintln!("[pointer] command: show_bot");
    let bot = app_handle.get_webview_window(BOT_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Bot window not found").recoverable(true)
    })?;
    let _ = bot.show();
    if let Some(window) = app_handle.get_webview_window(WINDOW_LABEL) {
        let _ = window.hide();
    }
    eprintln!("[pointer] command: show_bot -> done");
    Ok(())
}

/// ── Runtime commands ─────────────────────────────────────────────────
#[tauri::command]
pub fn set_window_position(app_handle: AppHandle, x: f64, y: f64) -> Result<(), AppError> {
    eprintln!("[pointer] command: set_window_position ({:.0}, {:.0})", x, y);
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Window not found").recoverable(true)
    })?;
    window
        .set_position(PhysicalPosition::new(x as i32, y as i32))
        .map_err(|e| AppError::new(codes::WINDOW_OPERATION_FAILED).message("Failed to set window position").debug(e.to_string()))?;

    let storage = crate::storage::StorageLayout::new();
    if let Ok(mut s) = AppSettings::load(&storage) {
        s.window_x = Some(x);
        s.window_y = Some(y);
        let _ = s.save(&storage);
    }
    Ok(())
}

#[tauri::command]
pub fn toggle_mini(app_handle: AppHandle) -> Result<(), AppError> {
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Window not found").recoverable(true)
    })?;
    let storage = crate::storage::StorageLayout::new();
    let mut settings = AppSettings::load(&storage)?;

    settings.mini_mode = !settings.mini_mode;
    eprintln!("[pointer] command: toggle_mini -> mini_mode={}", settings.mini_mode);

    let (w, h) = if settings.mini_mode {
        (MINI_WIDTH, MINI_HEIGHT)
    } else {
        (PANEL_WIDTH, PANEL_HEIGHT)
    };

    // Use the monitor the window is currently on.
    let mf = window
        .current_monitor()
        .ok()
        .flatten()
        .map(|m| MonitorFrame::from_monitor(&m))
        .unwrap_or_else(|| MonitorFrame {
            origin_x: 0.0,
            origin_y: 0.0,
            width: 1440.0,
            height: 900.0,
        });

    let pos_global = window.outer_position()
        .map_err(|e| AppError::new(codes::WINDOW_OPERATION_FAILED).debug(e.to_string()))?;
    let (new_global_x, new_global_y) = if settings.mini_mode {
        match settings.dock {
            DockMode::Left => {
                let local_x = PANEL_GAP;
                let local_y = ((mf.height - MINI_HEIGHT) / 2.0).max(PANEL_OFFSET);
                mf.local_to_global((local_x, local_y))
            }
            DockMode::Right => {
                let local_x = mf.width - MINI_WIDTH - PANEL_GAP;
                let local_y = ((mf.height - MINI_HEIGHT) / 2.0).max(PANEL_OFFSET);
                mf.local_to_global((local_x, local_y))
            }
            _ => (pos_global.x.max(0) as f64, pos_global.y.max(0) as f64),
        }
    } else {
        (pos_global.x.max(0) as f64, pos_global.y.max(0) as f64)
    };

    window
        .set_size(PhysicalSize::new(w as u32, h as u32))
        .map_err(|e| AppError::new(codes::WINDOW_OPERATION_FAILED).message("Failed to resize window").debug(e.to_string()))?;
    window
        .set_position(PhysicalPosition::new(new_global_x as i32, new_global_y as i32))
        .map_err(|e| AppError::new(codes::WINDOW_OPERATION_FAILED).message("Failed to reposition window").debug(e.to_string()))?;

    let _ = settings.save(&storage);
    eprintln!(
        "[pointer] command: toggle_mini -> resized to {:.0}x{:.0} at global=({:.0},{:.0})",
        w, h, new_global_x, new_global_y
    );
    Ok(())
}

#[tauri::command]
pub fn get_screen_size_cmd(app_handle: AppHandle) -> (f64, f64) {
    let (w, h) = screen_size(&app_handle);
    eprintln!("[pointer] command: get_screen_size -> {:.0}x{:.0}", w, h);
    (w, h)
}

#[tauri::command]
pub fn get_window_position(app_handle: AppHandle) -> Result<(f64, f64), AppError> {
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Window not found").recoverable(true)
    })?;
    let pos = window.outer_position()
        .map_err(|e| AppError::new(codes::WINDOW_OPERATION_FAILED).debug(e.to_string()))?;
    eprintln!("[pointer] command: get_window_position -> ({}, {})", pos.x, pos.y);
    Ok((pos.x as f64, pos.y as f64))
}

#[tauri::command]
pub fn hide_bot(app_handle: AppHandle) -> Result<(), AppError> {
    eprintln!("[pointer] command: hide_bot");
    if let Some(bot) = app_handle.get_webview_window(BOT_LABEL) {
        let _ = bot.hide();
        eprintln!("[pointer] command: hide_bot -> bot hidden");
    }
    Ok(())
}

#[tauri::command]
pub fn save_window_state(app_handle: AppHandle) -> Result<(), AppError> {
    eprintln!("[pointer] command: save_window_state");
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Window not found").recoverable(true)
    })?;
    let pos = window.outer_position().map_err(|e| {
        AppError::new(codes::WINDOW_OPERATION_FAILED).debug(e.to_string())
    })?;
    let storage = crate::storage::StorageLayout::new();
    if let Ok(mut s) = AppSettings::load(&storage) {
        s.window_x = Some(pos.x as f64);
        s.window_y = Some(pos.y as f64);
        let _ = s.save(&storage);
    }
    eprintln!("[pointer] command: save_window_state -> ({}, {})", pos.x, pos.y);
    Ok(())
}

#[tauri::command]
pub fn ensure_visible(app_handle: AppHandle) -> Result<(), AppError> {
    eprintln!("[pointer] command: ensure_visible");
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Window not found").recoverable(true)
    })?;
    if window.is_visible().unwrap_or(false) {
        let _ = window.set_focus();
        eprintln!("[pointer] command: ensure_visible -> already visible, focused");
    } else {
        let _ = window.show();
        let _ = window.set_focus();
        eprintln!("[pointer] command: ensure_visible -> shown and focused");
    }
    Ok(())
}

#[tauri::command]
pub fn get_window_visibility(app_handle: AppHandle) -> Result<bool, AppError> {
    eprintln!("[pointer] command: get_window_visibility");
    let window = app_handle.get_webview_window(WINDOW_LABEL).ok_or_else(|| {
        AppError::new(codes::WINDOW_NOT_FOUND).message("Window not found").recoverable(true)
    })?;
    let visible = window.is_visible().unwrap_or(false);
    eprintln!("[pointer] command: get_window_visibility -> {}", visible);
    Ok(visible)
}

/// ── Tests ────────────────────────────────────────────────────────────
#[cfg(test)]
mod tests {
    use super::*;

    fn cursor_in_monitor(cx: f64, cy: f64, mx: i32, my: i32, mw: u32, mh: u32) -> bool {
        cx >= mx as f64
            && cx < (mx as f64 + mw as f64)
            && cy >= my as f64
            && cy < (my as f64 + mh as f64)
    }

    // Convenience: build a MonitorFrame from raw values.
    fn mf(ox: f64, oy: f64, w: f64, h: f64) -> MonitorFrame {
        MonitorFrame {
            origin_x: ox,
            origin_y: oy,
            width: w,
            height: h,
        }
    }

    // ------------------------------------------------------------------
    // clamp_position
    // ------------------------------------------------------------------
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

    // ------------------------------------------------------------------
    // compute_cursor_position  (monitor‑local coords)
    // ------------------------------------------------------------------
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
    fn test_compute_cursor_position_on_secondary_display() {
        // Cursor at local (500,500) on a 1920×1080 monitor
        let (x, _y) = compute_cursor_position((500.0, 500.0), 1920.0, 1080.0);
        assert!(x > 500.0, "panel should be right of cursor: {x}");
        assert_eq!(x, 500.0 + PANEL_GAP);
    }

    #[test]
    fn test_compute_cursor_corner_origin() {
        // Cursor at far‑right edge → panel goes left
        let (x, _y) = compute_cursor_position((1900.0, 500.0), 1920.0, 1080.0);
        assert!(x < 1900.0, "should be left of cursor at far right edge: {x}");
    }

    // ------------------------------------------------------------------
    // compute_dock_position  (monitor‑local output, takes global cursor
    //                         for Cursor mode and converts internally)
    // ------------------------------------------------------------------
    #[test]
    fn test_compute_dock_left() {
        let (x, _y) = compute_dock_position(DockMode::Left, &mf(0.0, 0.0, 1440.0, 900.0), (0.0, 0.0), None, None);
        assert_eq!(x, PANEL_GAP);
    }

    #[test]
    fn test_compute_dock_right() {
        let (x, _y) = compute_dock_position(DockMode::Right, &mf(0.0, 0.0, 1440.0, 900.0), (0.0, 0.0), None, None);
        assert_eq!(x, 1440.0 - PANEL_WIDTH - PANEL_GAP);
    }

    #[test]
    fn test_compute_dock_right_on_secondary_display_local() {
        // Secondary monitor at global (1440,0), 1920×1080
        let (local_x, _y) =
            compute_dock_position(DockMode::Right, &mf(1440.0, 0.0, 1920.0, 1080.0), (0.0, 0.0), None, None);
        assert_eq!(local_x, 1920.0 - PANEL_WIDTH - PANEL_GAP);
    }

    #[test]
    fn test_compute_dock_floating_defaults_center() {
        let pos = compute_dock_position(DockMode::Floating, &mf(0.0, 0.0, 1440.0, 900.0), (0.0, 0.0), None, None);
        assert_eq!(pos.0, (1440.0 - PANEL_WIDTH) / 2.0);
        assert_eq!(pos.1, (900.0 - PANEL_HEIGHT) / 2.0);
    }

    #[test]
    fn test_compute_dock_floating_saved_local_position() {
        // saved_x/saved_y are already in monitor‑local coordinates
        let pos =
            compute_dock_position(DockMode::Floating, &mf(0.0, 0.0, 1440.0, 900.0), (0.0, 0.0), Some(100.0), Some(200.0));
        assert_eq!(pos.0, 100.0);
        assert_eq!(pos.1, 200.0);
    }

    #[test]
    fn test_compute_dock_floating_saved_local_position_clamped() {
        let pos = compute_dock_position(
            DockMode::Floating,
            &mf(0.0, 0.0, 1440.0, 900.0),
            (0.0, 0.0),
            Some(-100.0),
            Some(2000.0),
        );
        assert_eq!(pos.0, 0.0);
        assert_eq!(pos.1, 900.0 - PANEL_HEIGHT);
    }

    #[test]
    fn test_compute_dock_cursor_primary() {
        // Cursor at global (500,400) on primary → local is (500,400)
        let (x, _y) = compute_dock_position(DockMode::Cursor, &mf(0.0, 0.0, 1440.0, 900.0), (500.0, 400.0), None, None);
        assert_eq!(x, 500.0 + PANEL_GAP);
    }

    #[test]
    fn test_compute_dock_cursor_secondary_display() {
        // Cursor at global (1500,500) on secondary (origin 1440,0) → local (60,500)
        let (x, _y) =
            compute_dock_position(DockMode::Cursor, &mf(1440.0, 0.0, 1920.0, 1080.0), (1500.0, 500.0), None, None);
        assert_eq!(x, 60.0 + PANEL_GAP);
    }

    // ------------------------------------------------------------------
    // MonitorFrame coordinate conversion
    // ------------------------------------------------------------------
    #[test]
    fn test_monitor_frame_primary_origin() {
        let mf = MonitorFrame { origin_x: 0.0, origin_y: 0.0, width: 1440.0, height: 900.0 };
        assert_eq!(mf.local_to_global((100.0, 200.0)), (100.0, 200.0));
        assert_eq!(mf.global_to_local((100.0, 200.0)), (100.0, 200.0));
    }

    #[test]
    fn test_monitor_frame_secondary_origin() {
        let mf = MonitorFrame { origin_x: 1440.0, origin_y: 0.0, width: 1920.0, height: 1080.0 };
        // Local (100,200) → Global (1540,200)
        assert_eq!(mf.local_to_global((100.0, 200.0)), (1540.0, 200.0));
        // Global (1500,500) → Local (60,500)
        assert_eq!(mf.global_to_local((1500.0, 500.0)), (60.0, 500.0));
    }

    #[test]
    fn test_monitor_frame_secondary_vertical() {
        let mf = MonitorFrame { origin_x: 0.0, origin_y: 900.0, width: 1440.0, height: 1080.0 };
        assert_eq!(mf.local_to_global((0.0, 0.0)), (0.0, 900.0));
        assert_eq!(mf.global_to_local((500.0, 1000.0)), (500.0, 100.0));
    }

    // ------------------------------------------------------------------
    // cursor_in_monitor  (containment test helper)
    // ------------------------------------------------------------------
    #[test]
    fn test_cursor_in_monitor_primary() {
        assert!(cursor_in_monitor(500.0, 400.0, 0, 0, 1440, 900));
    }

    #[test]
    fn test_cursor_in_monitor_left_of_primary() {
        assert!(!cursor_in_monitor(-100.0, 400.0, 0, 0, 1440, 900));
    }

    #[test]
    fn test_cursor_in_monitor_above_primary() {
        assert!(!cursor_in_monitor(500.0, -50.0, 0, 0, 1440, 900));
    }

    #[test]
    fn test_cursor_in_monitor_right_of_primary() {
        assert!(!cursor_in_monitor(1500.0, 400.0, 0, 0, 1440, 900));
    }

    #[test]
    fn test_cursor_in_monitor_on_secondary_display_right() {
        assert!(cursor_in_monitor(1500.0, 400.0, 1440, 0, 1920, 1080));
    }

    #[test]
    fn test_cursor_in_monitor_on_secondary_display_below() {
        assert!(cursor_in_monitor(500.0, 950.0, 0, 900, 1920, 1080));
    }

    #[test]
    fn test_screen_size_fallback_constants() {
        assert_eq!(PANEL_WIDTH, 440.0);
        assert_eq!(PANEL_HEIGHT, 600.0);
        assert_eq!(BOT_SIZE, 44.0);
    }
}
