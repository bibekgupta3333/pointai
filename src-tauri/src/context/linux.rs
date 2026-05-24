// ── Linux context stub ──────────────────────────────────────────
// Uses X11 (xcb/libX11) for cursor position.
// Full screen capture implementation requires x11 + scrap crates.

/// Get cursor position via X11 query pointer.
/// Falls back to (0, 0) if X11 is unavailable.
pub fn get_mouse_position() -> (f64, f64) {
    #[cfg(target_os = "linux")]
    {
        // X11 implementation would use XQueryPointer
        // For now, return (0, 0) placeholder
        (0.0, 0.0)
    }
    #[cfg(not(target_os = "linux"))]
    {
        (0.0, 0.0)
    }
}

/// Linux screenshot stub — returns empty path.
pub fn capture_region(_path: &std::path::Path, _sound: bool) -> Result<String, String> {
    Err("Linux: screen capture not implemented".into())
}
