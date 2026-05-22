use crate::paths::is_pointer_owned_path;

#[allow(dead_code)]
pub fn is_allowed_path(path: &str) -> bool {
    is_pointer_owned_path(path)
}

pub fn redact_sensitive(text: &str, patterns: &[String]) -> String {
    let mut result = text.to_string();
    for pattern in patterns {
        let key = pattern.trim_end_matches('*');
        if !key.is_empty() && result.contains(key) {
            result = result.replace(key, "***");
        }
    }
    result
}

#[allow(dead_code)]
pub fn is_allowed_command(cmd: &str) -> bool {
    let allowed = ["opencode", "codex", "claude"];
    let trimmed = cmd.trim();
    allowed.iter().any(|a| trimmed == *a || trimmed.starts_with(&format!("{} ", a)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_redact_sensitive() {
        let patterns = vec!["API_KEY".to_string(), "SECRET".to_string()];
        let text = "My API_KEY is abc123 and my SECRET is xyz";
        let result = redact_sensitive(text, &patterns);
        assert_eq!(result, "My *** is abc123 and my *** is xyz");
    }

    #[test]
    fn test_redact_ignores_unmatched() {
        let patterns = vec!["NOT_FOUND".to_string()];
        let text = "this text has no match";
        assert_eq!(redact_sensitive(text, &patterns), text);
    }

    #[test]
    fn test_redact_empty_pattern() {
        let patterns = vec!["".to_string(), ".*".to_string()];
        let text = "hello world";
        assert_eq!(redact_sensitive(text, &patterns), text);
    }

    #[test]
    fn test_allowed_commands() {
        assert!(is_allowed_command("opencode"));
        assert!(is_allowed_command("opencode run --text"));
        assert!(is_allowed_command("codex"));
        assert!(is_allowed_command("claude"));
        assert!(!is_allowed_command("rm -rf /"));
        assert!(!is_allowed_command("bash"));
        assert!(!is_allowed_command("sudo"));
    }

    #[test]
    fn test_allowed_path() {
        let home = std::env::var("HOME").unwrap();
        assert!(is_allowed_path(&format!("{}/.pointer/drawer/drawer.html", home)));
        assert!(!is_allowed_path("/etc/passwd"));
        assert!(!is_allowed_path(&format!("{}/.ssh/id_rsa", home)));
    }
}
