use std::path::PathBuf;

use crate::paths::pointer_root;

use super::keychain;
use super::CredentialStatus;

pub struct CredentialsStore {
    root: PathBuf,
    keychain_available: bool,
}

impl CredentialsStore {
    pub fn new() -> Self {
        let root = pointer_root().join("credentials");
        let kc = keychain::is_available();
        if kc {
            eprintln!("[pointer] credentials: OS keychain available — using secure storage");
            Self::migrate_from_files(&root);
        } else {
            eprintln!("[pointer] credentials: OS keychain unavailable — using file storage");
        }
        Self {
            root,
            keychain_available: kc,
        }
    }

    pub fn get(&self, provider_id: &str) -> Option<String> {
        if let Some(key) = Self::env_var_for(provider_id) {
            return Some(key);
        }
        if self.keychain_available {
            if let Some(key) = keychain::get_key(provider_id) {
                return Some(key);
            }
            let path = self.key_path(provider_id);
            if path.exists() {
                if let Some(key) = self.read_file(&path) {
                    if keychain::store_key(provider_id, &key).is_ok() {
                        let _ = std::fs::remove_file(&path);
                        eprintln!("[pointer] credentials: lazy-migrated {} from file to keychain", provider_id);
                    }
                    return Some(key);
                }
            }
            return None;
        }
        self.read_file(&self.key_path(provider_id))
    }

    pub fn set(&self, provider_id: &str, key: &str) -> Result<(), String> {
        if self.keychain_available {
            keychain::store_key(provider_id, key)?;
            let path = self.key_path(provider_id);
            let _ = std::fs::remove_file(&path);
            Ok(())
        } else {
            self.set_in_file(provider_id, key)
        }
    }

    pub fn delete(&self, provider_id: &str) -> Result<(), String> {
        let _ = keychain::delete_key(provider_id);
        let path = self.key_path(provider_id);
        if path.exists() {
            std::fs::remove_file(&path).map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn status(&self, provider_id: &str) -> CredentialStatus {
        if Self::env_var_for(provider_id).is_some() {
            return CredentialStatus::EnvVar;
        }
        if self.keychain_available && keychain::get_key(provider_id).is_some() {
            return CredentialStatus::Set;
        }
        let path = self.key_path(provider_id);
        if path.exists() && self.read_file(&path).is_some() {
            return CredentialStatus::Set;
        }
        CredentialStatus::None
    }

    pub fn masked_key(&self, provider_id: &str) -> Option<String> {
        let key = self.get(provider_id)?;
        if key.len() <= 4 {
            return Some("***".to_string());
        }
        let prefix = &key[..3];
        let suffix = &key[key.len() - 4..];
        Some(format!("{}...{}", prefix, suffix))
    }

    fn read_file(&self, path: &PathBuf) -> Option<String> {
        std::fs::read_to_string(path)
            .ok()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    }

    fn migrate_from_files(root: &PathBuf) {
        let providers = ["chatgpt", "claude", "gemini", "openrouter", "opencode", "codex"];
        for provider in &providers {
            let path = root.join(format!("{}.key", provider));
            if !path.exists() {
                continue;
            }
            let key = match std::fs::read_to_string(&path) {
                Ok(s) => s.trim().to_string(),
                Err(_) => continue,
            };
            if key.is_empty() {
                continue;
            }
            if keychain::store_key(provider, &key).is_ok() {
                let _ = std::fs::remove_file(&path);
                eprintln!("[pointer] credentials: migrated {} from file to keychain", provider);
            }
        }
    }

    fn set_in_file(&self, provider_id: &str, key: &str) -> Result<(), String> {
        let path = self.key_path(provider_id);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::write(&path, key).map_err(|e| e.to_string())?;
        set_600_perms(&path)?;
        Ok(())
    }

    fn key_path(&self, provider_id: &str) -> PathBuf {
        self.root.join(format!("{}.key", provider_id))
    }

    fn env_var_for(provider_id: &str) -> Option<String> {
        let var = match provider_id {
            "chatgpt" => "OPENAI_API_KEY",
            "claude" => "ANTHROPIC_API_KEY",
            "gemini" => "GEMINI_API_KEY",
            "openrouter" => "OPENROUTER_API_KEY",
            _ => return None,
        };
        std::env::var(var).ok()
    }
}

#[cfg(target_os = "macos")]
fn set_600_perms(path: &PathBuf) -> Result<(), String> {
    #[allow(unused_imports)]
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
        .map_err(|e| e.to_string())
}

#[cfg(not(target_os = "macos"))]
fn set_600_perms(_path: &PathBuf) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static CRED_TEST_SEQ: AtomicU64 = AtomicU64::new(0);

    fn test_store() -> CredentialsStore {
        let seq = CRED_TEST_SEQ.fetch_add(1, Ordering::SeqCst);
        let tmp = std::env::temp_dir()
            .join(format!("pointer-cred-test-{}-{}", std::process::id(), seq));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        CredentialsStore { root: tmp, keychain_available: false }
    }

    #[test]
    fn test_roundtrip() {
        let store = test_store();
        store.set("chatgpt", "sk-test-key-12345").unwrap();
        assert_eq!(store.get("chatgpt").as_deref(), Some("sk-test-key-12345"));
    }

    #[test]
    fn test_missing() {
        let store = test_store();
        assert!(store.get("nonexistent").is_none());
    }

    #[test]
    fn test_delete() {
        let store = test_store();
        store.set("claude", "sk-ant-test").unwrap();
        store.delete("claude").unwrap();
        assert!(store.get("claude").is_none());
    }

    #[test]
    fn test_status_none() {
        let store = test_store();
        assert_eq!(store.status("chatgpt"), CredentialStatus::None);
    }

    #[test]
    fn test_status_set() {
        let store = test_store();
        store.set("chatgpt", "sk-test").unwrap();
        assert_eq!(store.status("chatgpt"), CredentialStatus::Set);
    }

    #[test]
    fn test_masked_key() {
        let store = test_store();
        store.set("chatgpt", "sk-abcdefgh1234").unwrap();
        let masked = store.masked_key("chatgpt").unwrap();
        assert!(masked.starts_with("sk-"));
        assert!(masked.ends_with("1234"));
    }

    #[test]
    fn test_masked_short_key() {
        let store = test_store();
        store.set("chatgpt", "abc").unwrap();
        let masked = store.masked_key("chatgpt").unwrap();
        assert_eq!(masked, "***");
    }

    #[test]
    fn test_masked_missing_key() {
        let store = test_store();
        assert!(store.masked_key("nonexistent").is_none());
    }

    #[test]
    fn test_get_trims_stored_key() {
        let store = test_store();
        store.set("chatgpt", "  trimmed-key  ").unwrap();
        assert_eq!(store.get("chatgpt").as_deref(), Some("trimmed-key"));
    }

    #[test]
    fn test_delete_nonexistent() {
        let store = test_store();
        assert!(store.delete("nonexistent").is_ok());
    }

    #[test]
    fn test_multiple_providers_independent() {
        let store = test_store();
        store.set("chatgpt", "openai-key").unwrap();
        store.set("claude", "anthropic-key").unwrap();
        assert_eq!(store.get("chatgpt").as_deref(), Some("openai-key"));
        assert_eq!(store.get("claude").as_deref(), Some("anthropic-key"));
        assert!(store.get("gemini").is_none());
    }

    #[test]
    fn test_keychain_fallback_when_unavailable() {
        let store = test_store();
        store.set("chatgpt", "file-only-key").unwrap();
        assert_eq!(store.get("chatgpt").as_deref(), Some("file-only-key"));
        assert_eq!(store.status("chatgpt"), CredentialStatus::Set);
    }

    #[test]
    fn test_file_migration_on_get() {
        let seq = CRED_TEST_SEQ.fetch_add(1, Ordering::SeqCst);
        let tmp = std::env::temp_dir()
            .join(format!("pointer-cred-migrate-test-{}-{}", std::process::id(), seq));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();

        let store = CredentialsStore { root: tmp.clone(), keychain_available: false };
        store.set("chatgpt", "migrate-me").unwrap();
        drop(store);

        let store = CredentialsStore { root: tmp.clone(), keychain_available: true };
        assert_eq!(store.get("chatgpt").as_deref(), Some("migrate-me"));

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
