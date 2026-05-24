pub mod export;
pub mod truncate;

use serde::{Deserialize, Serialize};
use std::path::Path;

use crate::error::{AppError, codes};
use crate::storage::StorageLayout;

pub fn generate_id() -> String {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    format!("ses_{}", ts)
}

pub fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CaptureMode {
    Text,
    Region,
    Clipboard,
    Manual,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SessionStatus {
    Active,
    Complete,
    Cancelled,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CaptureSource {
    Selection,
    Clipboard,
    Region,
    Manual,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MessageRole {
    User,
    Assistant,
    System,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CapturedContext {
    pub mode: CaptureMode,
    pub active_app: String,
    pub bundle_id: String,
    pub cursor_x: f64,
    pub cursor_y: f64,
    pub selected_text: String,
    pub region_path: Option<String>,
    pub source: CaptureSource,
    pub captured_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Message {
    pub role: MessageRole,
    pub content: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub mode: CaptureMode,
    pub provider: String,
    pub status: SessionStatus,
    pub context: CapturedContext,
    pub messages: Vec<Message>,
    pub created_at: u64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub mode: CaptureMode,
    pub provider: String,
    pub status: SessionStatus,
    pub preview: String,
    pub created_at: u64,
}

const PREVIEW_LEN: usize = 120;
const INDEX_MAX: usize = 50;

fn write_atomic(path: &Path, content: &str) -> Result<(), std::io::Error> {
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, content)?;
    std::fs::rename(&tmp, path)?;
    Ok(())
}

pub fn compute_preview(session: &Session) -> String {
    for msg in &session.messages {
        if matches!(msg.role, MessageRole::User) {
            let trimmed = msg.content.trim();
            if !trimmed.is_empty() {
                let preview: String = trimmed.chars().take(PREVIEW_LEN).collect();
                return if trimmed.chars().count() > PREVIEW_LEN {
                    format!("{}...", preview)
                } else {
                    preview.to_string()
                };
            }
        }
    }
    for msg in &session.messages {
        if matches!(msg.role, MessageRole::Assistant) {
            let trimmed = msg.content.trim();
            if !trimmed.is_empty() {
                let preview: String = trimmed.chars().take(PREVIEW_LEN).collect();
                return if trimmed.chars().count() > PREVIEW_LEN {
                    format!("{}...", preview)
                } else {
                    preview.to_string()
                };
            }
        }
    }
    String::new()
}

pub fn to_summary(session: &Session) -> SessionSummary {
    SessionSummary {
        id: session.id.clone(),
        mode: session.mode.clone(),
        provider: session.provider.clone(),
        status: session.status.clone(),
        preview: compute_preview(session),
        created_at: session.created_at,
    }
}

pub fn save_session(storage: &StorageLayout, session: &Session) -> Result<(), AppError> {
    let path = storage.session_file(&session.id);
    let json = serde_json::to_string_pretty(session).map_err(|e| {
        AppError::new("SESSION_SERIALIZE_FAILED")
            .message("Failed to serialize session")
            .recoverable(true)
            .debug(e.to_string())
    })?;

    write_atomic(&path, &json).map_err(|e| {
        AppError::new(codes::SESSION_SAVE_FAILED)
            .message("Failed to save session")
            .recoverable(true)
            .debug(format!("write {:?}: {}", path, e))
    })?;

    update_index(storage, session)
}

pub fn load_session(storage: &StorageLayout, id: &str) -> Result<Session, AppError> {
    let path = storage.session_file(id);
    if !path.exists() {
        eprintln!("[pointer] session: load_session id={} -> not found at {:?}", id, path);
        return Err(AppError::new(codes::SESSION_NOT_FOUND)
            .message(format!("Session {} not found", id))
            .recoverable(true));
    }
    let content = std::fs::read_to_string(&path).map_err(|e| {
        AppError::new(codes::SESSION_SAVE_FAILED)
            .message("Failed to read session file")
            .recoverable(true)
            .debug(format!("read {:?}: {}", path, e))
    })?;
    let session = serde_json::from_str::<Session>(&content).map_err(|e| {
        AppError::new("SESSION_CORRUPT")
            .message("Session file is corrupted")
            .recoverable(false)
            .debug(format!("parse {:?}: {}", path, e))
    })?;
    eprintln!("[pointer] session: load_session id={} -> {} msgs, status={:?}", id, session.messages.len(), session.status);
    Ok(session)
}

pub fn load_last_session(storage: &StorageLayout) -> Result<Session, AppError> {
    match load_index(storage) {
        Ok(entries) => {
            if let Some(latest) = entries.first() {
                eprintln!("[pointer] session: load_last_session -> id={} from index", latest.id);
                return load_session(storage, &latest.id);
            }
        }
        Err(_) => {
            if let Ok(entries) = rebuild_index(storage) {
                if let Some(latest) = entries.first() {
                    eprintln!("[pointer] session: load_last_session -> id={} from rebuild", latest.id);
                    return load_session(storage, &latest.id);
                }
            }
        }
    }
    if let Ok(entries) = rebuild_index(storage) {
        if let Some(latest) = entries.first() {
            eprintln!("[pointer] session: load_last_session -> id={} from rebuild(2)", latest.id);
            return load_session(storage, &latest.id);
        }
    }
    eprintln!("[pointer] session: load_last_session -> no sessions found");
    Err(AppError::new(codes::SESSION_NOT_FOUND)
        .message("No sessions found")
        .recoverable(true))
}

pub fn list_sessions(
    storage: &StorageLayout,
    limit: Option<usize>,
) -> Result<Vec<SessionSummary>, AppError> {
    let limit = limit.unwrap_or(INDEX_MAX);
    match load_index(storage) {
        Ok(mut entries) => {
            entries.truncate(limit);
            eprintln!("[pointer] session: list_sessions -> {} entries (limit={})", entries.len(), limit);
            Ok(entries)
        }
        Err(_) => rebuild_index(storage).map(|mut e| {
            e.truncate(limit);
            eprintln!("[pointer] session: list_sessions -> {} after rebuild (limit={})", e.len(), limit);
            e
        }),
    }
}

pub fn clear_history(storage: &StorageLayout, scope: &str) -> Result<(), AppError> {
    eprintln!("[pointer] session: clear_history scope={}", scope);
    let sessions_dir = storage.sessions();
    let captures_dir = storage.captures();
    let logs_dir = storage.logs();
    let dirs: Vec<&Path> = match scope {
        "sessions" => vec![&sessions_dir],
        "captures" => vec![&captures_dir],
        "logs" => vec![&logs_dir],
        "all" => vec![&sessions_dir, &captures_dir, &logs_dir],
        _ => {
            return Err(AppError::new("INVALID_SCOPE")
                .message("Scope must be one of: sessions, captures, logs, all")
                .recoverable(true))
        }
    };

    for dir in dirs {
        if dir.exists() {
            std::fs::remove_dir_all(dir).map_err(|e| {
                AppError::new("CLEAR_FAILED")
                    .message(format!("Failed to clear {:?}", dir))
                    .recoverable(true)
                    .debug(e.to_string())
            })?;
            std::fs::create_dir_all(dir).map_err(|e| {
                AppError::new("CLEAR_FAILED")
                    .message("Failed to recreate directory after clear")
                    .recoverable(true)
                    .debug(e.to_string())
            })?;
            eprintln!("[pointer] session: clear_history -> cleared {:?}", dir);
        }
    }
    Ok(())
}

fn load_index(storage: &StorageLayout) -> Result<Vec<SessionSummary>, AppError> {
    let path = storage.session_index();
    if !path.exists() {
        return Ok(Vec::new());
    }
    let content = std::fs::read_to_string(&path).map_err(|e| {
        AppError::new(codes::SESSION_SAVE_FAILED)
            .message("Failed to read session index")
            .recoverable(true)
            .debug(format!("read {:?}: {}", path, e))
    })?;
    serde_json::from_str::<Vec<SessionSummary>>(&content).map_err(|_| {
        AppError::new("INDEX_CORRUPT")
            .message("Session index is corrupted, rebuilding...")
            .recoverable(true)
    })
}

fn save_index(storage: &StorageLayout, entries: &[SessionSummary]) -> Result<(), AppError> {
    let path = storage.session_index();
    let json = serde_json::to_string_pretty(entries).map_err(|e| {
        AppError::new("INDEX_SERIALIZE_FAILED")
            .message("Failed to serialize session index")
            .recoverable(true)
            .debug(e.to_string())
    })?;
    write_atomic(&path, &json).map_err(|e| {
        AppError::new("INDEX_SAVE_FAILED")
            .message("Failed to write session index")
            .recoverable(true)
            .debug(format!("write {:?}: {}", path, e))
    })
}

fn update_index(storage: &StorageLayout, session: &Session) -> Result<(), AppError> {
    let summary = to_summary(session);
    let mut entries = load_index(storage).unwrap_or_default();
    entries.retain(|e| e.id != session.id);
    entries.insert(0, summary);
    entries.truncate(INDEX_MAX);
    save_index(storage, &entries)
}

fn rebuild_index(storage: &StorageLayout) -> Result<Vec<SessionSummary>, AppError> {
    let dir = storage.sessions();
    if !dir.exists() {
        return Ok(Vec::new());
    }

    let mut summaries = Vec::new();
    let read_dir = std::fs::read_dir(&dir).map_err(|e| {
        AppError::new("INDEX_REBUILD_FAILED")
            .message("Failed to read sessions directory")
            .recoverable(true)
            .debug(e.to_string())
    })?;

    for entry in read_dir.flatten() {
        let path = entry.path();
        if !matches!(path.extension(), Some(ext) if ext == "json") {
            continue;
        }
        if !path
            .file_stem()
            .is_some_and(|name| name.to_string_lossy().starts_with("ses_"))
        {
            continue;
        }

        if let Ok(content) = std::fs::read_to_string(&path) {
            if let Ok(s) = serde_json::from_str::<Session>(&content) {
                summaries.push(to_summary(&s));
            }
        }
    }

    summaries.sort_by_key(|b| std::cmp::Reverse(b.created_at));
    summaries.truncate(INDEX_MAX);
    let _ = save_index(storage, &summaries);
    Ok(summaries)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn test_storage() -> (StorageLayout, std::path::PathBuf) {
        let seq = TEST_SEQ.fetch_add(1, Ordering::SeqCst);
        let tmp = std::env::temp_dir()
            .join(format!("pointer-session-test-{}-{}", std::process::id(), seq));
        let _ = fs::remove_dir_all(&tmp);
        let storage = StorageLayout::with_root(tmp.clone());
        storage.ensure_dirs().unwrap();
        (storage, tmp)
    }

    fn sample_context() -> CapturedContext {
        CapturedContext {
            mode: CaptureMode::Text,
            active_app: "Terminal".to_string(),
            bundle_id: "com.apple.Terminal".to_string(),
            cursor_x: 100.0,
            cursor_y: 200.0,
            selected_text: "error: something broke".to_string(),
            region_path: None,
            source: CaptureSource::Selection,
            captured_at: now_secs(),
        }
    }

    fn sample_session(id: &str) -> Session {
        Session {
            id: id.to_string(),
            mode: CaptureMode::Text,
            provider: "opencode".to_string(),
            status: SessionStatus::Active,
            context: sample_context(),
            messages: vec![
                Message {
                    role: MessageRole::User,
                    content: "explain this error".to_string(),
                    timestamp: now_secs(),
                },
                Message {
                    role: MessageRole::Assistant,
                    content: "This is a build error caused by a missing semicolon.".to_string(),
                    timestamp: now_secs() + 1,
                },
            ],
            created_at: now_secs(),
            updated_at: now_secs() + 1,
        }
    }

    #[test]
    fn test_generate_id() {
        let id = generate_id();
        assert!(id.starts_with("ses_"));
        assert!(id.len() > 5);
    }

    #[test]
    fn test_compute_preview() {
        let session = sample_session("ses_test_preview");
        let preview = compute_preview(&session);
        assert!(preview.contains("explain this error"));
    }

    #[test]
    fn test_compute_preview_empty() {
        let mut session = sample_session("ses_empty_preview");
        session.messages.clear();
        assert_eq!(compute_preview(&session), "");
    }

    #[test]
    fn test_compute_preview_truncates() {
        let long = "a".repeat(PREVIEW_LEN + 50);
        let mut session = sample_session("ses_long");
        session.messages = vec![Message {
            role: MessageRole::User,
            content: long,
            timestamp: now_secs(),
        }];
        let preview = compute_preview(&session);
        assert_eq!(preview.len(), PREVIEW_LEN + 3);
    }

    #[test]
    fn test_save_and_load_session() {
        let (storage, tmp) = test_storage();
        let session = sample_session("ses_save_load");
        save_session(&storage, &session).unwrap();

        let loaded = load_session(&storage, "ses_save_load").unwrap();
        assert_eq!(loaded.id, "ses_save_load");
        assert_eq!(loaded.messages.len(), 2);
        assert_eq!(loaded.context.active_app, "Terminal");
        assert!(storage.session_file("ses_save_load").exists());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_load_missing_session() {
        let (storage, tmp) = test_storage();
        let result = load_session(&storage, "ses_nonexistent");
        assert!(result.is_err());
        assert_eq!(result.unwrap_err().code, "SESSION_NOT_FOUND");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_load_corrupt_session() {
        let (storage, tmp) = test_storage();
        let path = storage.session_file("ses_corrupt");
        fs::write(&path, "not valid json").unwrap();

        let result = load_session(&storage, "ses_corrupt");
        assert!(result.is_err());
        assert_eq!(result.unwrap_err().code, "SESSION_CORRUPT");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_save_and_list_sessions() {
        let (storage, tmp) = test_storage();
        let s1 = sample_session("ses_first");
        let mut s2 = sample_session("ses_second");
        s2.created_at = s1.created_at + 10;

        save_session(&storage, &s1).unwrap();
        save_session(&storage, &s2).unwrap();

        let entries = list_sessions(&storage, None).unwrap();
        assert_eq!(entries.len(), 2);
        assert_eq!(entries[0].id, "ses_second");
        assert_eq!(entries[1].id, "ses_first");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_session_is_human_readable() {
        let (storage, tmp) = test_storage();
        let session = sample_session("ses_readable");
        save_session(&storage, &session).unwrap();

        let path = storage.session_file("ses_readable");
        let content = fs::read_to_string(&path).unwrap();
        assert!(content.contains("explain this error"));
        assert!(content.contains("Terminal"));
        assert!(content.contains("\"activeApp\""));
        assert!(content.contains("\"createdAt\""));

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_clear_sessions() {
        let (storage, tmp) = test_storage();
        let session = sample_session("ses_clear");
        save_session(&storage, &session).unwrap();
        assert!(storage.session_file("ses_clear").exists());

        clear_history(&storage, "sessions").unwrap();
        assert!(!storage.session_file("ses_clear").exists());
        assert!(storage.sessions().exists());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_clear_all() {
        let (storage, tmp) = test_storage();
        let session = sample_session("ses_clear_all");
        save_session(&storage, &session).unwrap();

        fs::write(storage.captures().join("shot.png"), "img").unwrap();
        fs::write(storage.logs().join("debug.log"), "log").unwrap();

        clear_history(&storage, "all").unwrap();
        assert!(storage.sessions().exists());
        assert!(storage.captures().exists());
        assert!(storage.logs().exists());
        assert_eq!(fs::read_dir(storage.sessions()).unwrap().count(), 0);
        assert_eq!(fs::read_dir(storage.captures()).unwrap().count(), 0);
        assert_eq!(fs::read_dir(storage.logs()).unwrap().count(), 0);

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_clear_invalid_scope() {
        let (storage, tmp) = test_storage();
        let result = clear_history(&storage, "invalid");
        assert!(result.is_err());
        assert_eq!(result.unwrap_err().code, "INVALID_SCOPE");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_index_maintained_on_save() {
        let (storage, tmp) = test_storage();
        let session = sample_session("ses_indexed");
        save_session(&storage, &session).unwrap();

        let index = load_index(&storage).unwrap();
        assert_eq!(index.len(), 1);
        assert_eq!(index[0].id, "ses_indexed");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_index_updates_existing() {
        let (storage, tmp) = test_storage();
        let mut s = sample_session("ses_update");
        save_session(&storage, &s).unwrap();

        s.status = SessionStatus::Complete;
        save_session(&storage, &s).unwrap();

        let entries = list_sessions(&storage, None).unwrap();
        assert_eq!(entries.len(), 1);
        assert!(matches!(entries[0].status, SessionStatus::Complete));

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_index_rebuild_on_corruption() {
        let (storage, tmp) = test_storage();
        let s = sample_session("ses_rebuild");
        save_session(&storage, &s).unwrap();

        let idx_path = storage.session_index();
        fs::write(&idx_path, "corrupt garbage").unwrap();

        let entries = list_sessions(&storage, None).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].id, "ses_rebuild");
        assert!(idx_path.exists());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_load_last_session() {
        let (storage, tmp) = test_storage();
        let s1 = sample_session("ses_older");
        let mut s2 = sample_session("ses_newer");
        s2.created_at = now_secs() + 100;
        save_session(&storage, &s1).unwrap();
        save_session(&storage, &s2).unwrap();

        let last = load_last_session(&storage).unwrap();
        assert_eq!(last.id, "ses_newer");

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_load_last_session_empty() {
        let (storage, tmp) = test_storage();
        let result = load_last_session(&storage);
        assert!(result.is_err());

        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_captured_context_serialization() {
        let ctx = sample_context();
        let json = serde_json::to_value(&ctx).unwrap();
        assert_eq!(json["mode"], "text");
        assert_eq!(json["activeApp"], "Terminal");
        assert_eq!(json["cursorX"], 100.0);
        assert_eq!(json["source"], "selection");
    }

    #[test]
    fn test_session_summary_contains_preview() {
        let session = sample_session("ses_summary");
        let summary = to_summary(&session);
        assert_eq!(summary.id, "ses_summary");
        assert!(summary.preview.contains("explain this error"));
    }

    #[test]
    fn test_atomic_write_does_not_corrupt() {
        let (storage, tmp) = test_storage();
        let path = storage.sessions().join("atomic_test.json");

        write_atomic(&path, r#"{"valid": true}"#).unwrap();
        assert!(path.exists());
        let content = fs::read_to_string(&path).unwrap();
        assert_eq!(content, r#"{"valid": true}"#);

        let _ = fs::remove_dir_all(&tmp);
    }
}
