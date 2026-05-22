mod macos;

use crate::error::AppError;
use crate::session::{CapturedContext, CaptureMode};
use crate::storage::StorageLayout;

pub use macos::get_mouse_position;

pub fn capture_context(
    _storage: &StorageLayout,
    mode: CaptureMode,
) -> Result<CapturedContext, AppError> {
    macos::capture_text_context(mode)
}

pub fn capture_region(
    storage: &StorageLayout,
    sound: bool,
) -> Result<String, AppError> {
    let path = macos::capture_region_interactive(storage, sound)?;
    Ok(path)
}
