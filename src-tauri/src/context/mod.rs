mod macos;
pub mod clipboard;

use crate::error::AppError;
use crate::session::{CapturedContext, CaptureMode};
use crate::storage::StorageLayout;

pub use macos::get_mouse_position;
pub use macos::capture_region_centered;

pub fn capture_context(
    _storage: &StorageLayout,
    mode: CaptureMode,
) -> Result<CapturedContext, AppError> {
    eprintln!("[pointer] context: capture_context mode={:?}", mode);
    let result = macos::capture_text_context(mode);
    if let Ok(ref ctx) = result {
        eprintln!("[pointer] context: capture_context -> app={}, text_len={}", ctx.active_app, ctx.selected_text.len());
    }
    result
}

pub fn capture_region(
    storage: &StorageLayout,
    sound: bool,
) -> Result<String, AppError> {
    eprintln!("[pointer] context: capture_region sound={}", sound);
    let result = macos::capture_region_interactive(storage, sound);
    if let Ok(ref path) = result {
        eprintln!("[pointer] context: capture_region -> {}", path);
    }
    result
}
