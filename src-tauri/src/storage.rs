use std::path::PathBuf;

const POINTER_DIR: &str = ".pointer";

const SUBDIRS: &[&str] = &["drawer", "sessions", "captures", "logs"];

#[allow(dead_code)]
fn chrono_for_log() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    format!("ts={}", secs)
}

#[derive(Debug, Clone)]
pub struct StorageLayout {
    root: PathBuf,
}

impl StorageLayout {
    pub fn new() -> Self {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/Users/guest".to_string());
        Self {
            root: PathBuf::from(home).join(POINTER_DIR),
        }
    }

    #[allow(dead_code)]
    pub fn with_root(root: PathBuf) -> Self {
        Self { root }
    }

    pub fn root(&self) -> &PathBuf {
        &self.root
    }

    #[allow(dead_code)]
    pub fn drawer(&self) -> PathBuf {
        self.root.join("drawer")
    }

    #[allow(dead_code)]
    pub fn drawer_html(&self) -> PathBuf {
        self.drawer().join("drawer.html")
    }

    pub fn sessions(&self) -> PathBuf {
        self.root.join("sessions")
    }

    pub fn session_index(&self) -> PathBuf {
        self.sessions().join("index.json")
    }

    pub fn session_file(&self, id: &str) -> PathBuf {
        self.sessions().join(format!("{}.json", id))
    }

    pub fn captures(&self) -> PathBuf {
        self.root.join("captures")
    }

    pub fn logs(&self) -> PathBuf {
        self.root.join("logs")
    }

    pub fn settings(&self) -> PathBuf {
        self.root.join("settings.json")
    }

    #[allow(dead_code)]
    pub fn log_file(&self) -> PathBuf {
        self.logs().join("pointer.log")
    }

    /// Append a line to the debug log file.
    #[allow(dead_code)]
    pub fn write_log(&self, line: &str) {
        let path = self.log_file();
        let entry = format!("[{}] {}\n", chrono_for_log(), line);
        let _ = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open(&path)
            .and_then(|f| {
                use std::io::Write;
                let mut w = std::io::BufWriter::new(f);
                w.write_all(entry.as_bytes())
            });
    }

    pub fn ensure_dirs(&self) -> Result<(), std::io::Error> {
        eprintln!("[pointer] storage: ensuring dirs at {:?}", self.root);
        for sub in SUBDIRS {
            let dir = self.root.join(sub);
            std::fs::create_dir_all(&dir)?;
            eprintln!("[pointer] storage: ensured {:?}", dir);
        }
        Ok(())
    }
}

impl Default for StorageLayout {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn test_storage_paths() {
        let s = StorageLayout::new();
        assert!(s.root().ends_with(".pointer"));
        assert!(s.drawer().ends_with("drawer"));
        assert!(s.drawer_html().ends_with("drawer.html"));
        assert!(s.sessions().ends_with("sessions"));
        assert!(s.captures().ends_with("captures"));
        assert!(s.logs().ends_with("logs"));
        assert!(s.settings().ends_with("settings.json"));
    }

    #[test]
    fn test_ensure_dirs_creates_all() {
        let tmp = std::env::temp_dir().join(format!("pointer-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);

        let s = StorageLayout::with_root(tmp.clone());
        s.ensure_dirs().expect("ensure_dirs should succeed");

        assert!(tmp.join("drawer").is_dir());
        assert!(tmp.join("sessions").is_dir());
        assert!(tmp.join("captures").is_dir());
        assert!(tmp.join("logs").is_dir());

        let _ = fs::remove_dir_all(&tmp);
    }
}
