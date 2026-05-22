//! Window lifecycle and launch argument handling for the Pointer panel.

use tauri::{App, WebviewUrl, WebviewWindowBuilder};

const DEFAULT_PANEL_X: i32 = 400;
const DEFAULT_PANEL_Y: i32 = 200;
const PANEL_WIDTH: f64 = 440.0;
const PANEL_HEIGHT: f64 = 600.0;

/// Launch-time options passed by the Node drawer script or future hotkey shim.
#[derive(Debug, Clone, Copy)]
pub struct LaunchOptions {
    pub x: i32,
    pub y: i32,
}

impl Default for LaunchOptions {
    fn default() -> Self {
        Self {
            x: DEFAULT_PANEL_X,
            y: DEFAULT_PANEL_Y,
        }
    }
}

impl LaunchOptions {
    /// Parse `--x <number> --y <number>` from process arguments.
    pub fn from_env_args() -> Self {
        let args: Vec<String> = std::env::args().collect();
        let mut options = Self::default();

        for (index, arg) in args.iter().enumerate() {
            match arg.as_str() {
                "--x" => {
                    options.x = args
                        .get(index + 1)
                        .and_then(|value| value.parse().ok())
                        .unwrap_or(DEFAULT_PANEL_X);
                }
                "--y" => {
                    options.y = args
                        .get(index + 1)
                        .and_then(|value| value.parse().ok())
                        .unwrap_or(DEFAULT_PANEL_Y);
                }
                _ => {}
            }
        }

        options
    }
}

/// Create the main floating Pointer panel.
pub fn create_main_window(app: &App, options: LaunchOptions) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .inner_size(PANEL_WIDTH, PANEL_HEIGHT)
        .position(options.x as f64, options.y as f64)
        .build()?;

    Ok(())
}
