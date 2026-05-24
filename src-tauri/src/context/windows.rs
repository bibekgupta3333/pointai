// ── Windows context stub ────────────────────────────────────────
// Uses Windows API (user32.dll) for cursor position.
// Full screen capture implementation requires windows-rs + scrap crates.

/// Get cursor position in screen coordinates using Windows API (via FFI).
/// Falls back to (0, 0) if unavailable.
pub fn get_mouse_position() -> (f64, f64) {
    #[cfg(target_os = "windows")]
    {
        extern "system" {
            fn GetCursorPos(lpPoint: *mut std::ffi::c_void) -> i32;
        }
        let mut point: [i32; 2] = [0, 0];
        unsafe {
            GetCursorPos(point.as_mut_ptr() as *mut std::ffi::c_void);
        }
        (point[0] as f64, point[1] as f64)
    }
    #[cfg(not(target_os = "windows"))]
    {
        (0.0, 0.0)
    }
}

/// Windows screenshot stub — returns empty path.
pub fn capture_region(_path: &std::path::Path, _sound: bool) -> Result<String, String> {
    Err("Windows: screen capture not implemented".into())
}
