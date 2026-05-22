//! Filesystem path helpers for Pointer's local-only storage.
//!
//! The panel currently reads `~/.pointer/drawer/drawer.html` as a compatibility
//! bridge with the Node drawer script. Keep this access narrow: frontend file
//! reads should only touch Pointer-owned paths.

use std::path::{Component, Path, PathBuf};

/// Return the current user's home directory as a string.
pub fn home_dir() -> String {
    std::env::var("HOME").unwrap_or_else(|_| "/Users/guest".to_string())
}

/// Root directory for all Pointer-owned local data.
pub fn pointer_root() -> PathBuf {
    PathBuf::from(home_dir()).join(".pointer")
}

/// Normalize a path without requiring it to exist.
///
/// This removes `.` and resolves `..` lexically, which lets us reject obvious
/// path traversal attempts before reading from disk.
fn normalize_path(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();

    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                normalized.pop();
            }
            other => normalized.push(other.as_os_str()),
        }
    }

    normalized
}

/// True when `raw_path` points inside Pointer's local data directory.
pub fn is_pointer_owned_path(raw_path: &str) -> bool {
    let requested = normalize_path(Path::new(raw_path));
    let root = normalize_path(&pointer_root());
    requested.starts_with(root)
}
