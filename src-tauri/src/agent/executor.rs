use serde_json::Value;

use crate::accessibility;

pub trait ToolExecutor: Send + Sync {
    fn execute(&self, tool_name: &str, arguments: &Value) -> Result<String, String>;
}

// ── Real executor for the agent loop ───────────────────────────────

pub struct MiniExecutor;

impl ToolExecutor for MiniExecutor {
    fn execute(&self, tool_name: &str, arguments: &Value) -> Result<String, String> {
        match tool_name {
            "edit_selected_text" => execute_edit_selected_text(arguments),
            "get_selected_text" => execute_get_selected_text(),
            "read_file" => execute_read_file(arguments),
            "write_file" => execute_write_file(arguments),
            "run_terminal_command" => execute_run_terminal_command(arguments),
            "search_web" => execute_search_web(arguments),
            _ => Err(format!("Unknown tool: {}", tool_name)),
        }
    }
}

// ── Tool implementations ──────────────────────────────────────────

fn execute_edit_selected_text(arguments: &Value) -> Result<String, String> {
    let new_text = arguments["new_text"]
        .as_str()
        .ok_or("Missing 'new_text' argument")?;

    let pid = frontmost_pid()?;

    // Use accessibility module to replace text
    let provider = accessibility::create_provider();
    provider
        .replace_selected_text(pid, new_text)
        .map_err(|e| format!("Failed to edit text: {}", e))?;

    Ok(format!("Text replaced with: {}", new_text))
}

fn execute_get_selected_text() -> Result<String, String> {
    let pid = frontmost_pid()?;
    let provider = accessibility::create_provider();
    let text = provider
        .selected_text(pid)
        .map_err(|e| format!("Failed to read selection: {}", e))?
        .unwrap_or_default();

    Ok(text)
}

fn execute_read_file(arguments: &Value) -> Result<String, String> {
    let path = arguments["path"]
        .as_str()
        .ok_or("Missing 'path' argument")?;

    // Only allow files under home directory
    let home = crate::paths::home_dir();
    let full_path = std::path::PathBuf::from(&home).join(path);

    // Security: ensure the path starts with home dir
    let canonical = full_path.canonicalize().map_err(|_| format!("Path not found: {}", path))?;
    if !canonical.starts_with(&home) {
        return Err(format!("Path outside home directory: {}", path));
    }

    let content = std::fs::read_to_string(&canonical)
        .map_err(|e| format!("Failed to read file: {}", e))?;

    Ok(content)
}

// ── write_file ───────────────────────────────────────────────────

fn execute_write_file(arguments: &Value) -> Result<String, String> {
    let path = arguments["path"]
        .as_str()
        .ok_or("Missing 'path' argument")?;
    let content = arguments["content"]
        .as_str()
        .ok_or("Missing 'content' argument")?;

    let home = crate::paths::home_dir();
    let full_path = std::path::PathBuf::from(&home).join(path);

    let canonical = full_path.canonicalize().ok();
    if let Some(ref c) = canonical {
        if !c.starts_with(&home) {
            return Err(format!("Path outside home directory: {}", path));
        }
    }

    // Create parent directories
    if let Some(parent) = full_path.parent() {
        std::fs::create_dir_all(parent).map_err(|e| format!("Failed to create directories: {}", e))?;
    }

    std::fs::write(&full_path, content)
        .map_err(|e| format!("Failed to write file: {}", e))?;

    Ok(format!("Wrote {} bytes to {}", content.len(), path))
}

// ── run_terminal_command ────────────────────────────────────────

/// Commands allowed without explicit confirmation.
const SAFE_COMMANDS: &[&str] = &[
    "ls", "cat", "pwd", "echo", "whoami", "date", "which", "head", "tail",
    "wc", "sort", "uniq", "grep", "find", "diff", "stat", "du", "df", "ps", "env", "printenv",
];

/// Commands that always require confirmation.
const DESTRUCTIVE_COMMANDS: &[&str] = &[
    "rm", "sudo", "chmod", "chown", "curl", "wget", "mkdir", "touch", "mv", "cp", "dd", "kill",
];

fn execute_run_terminal_command(arguments: &Value) -> Result<String, String> {
    let command = arguments["command"]
        .as_str()
        .ok_or("Missing 'command' argument")?;

    let cmd_name = command.split_whitespace().next().unwrap_or("");
    let is_safe = SAFE_COMMANDS.contains(&cmd_name);
    let is_destructive = DESTRUCTIVE_COMMANDS.contains(&cmd_name);

    if !is_safe && !is_destructive {
        return Err(format!("Command '{}' is not in the allowed list. Use one of: {}",
            cmd_name, SAFE_COMMANDS.join(", ")));
    }

    if is_destructive {
        return Err(format!("Command '{}' requires user confirmation. Please confirm before running destructive operations.", cmd_name));
    }

    let output = std::process::Command::new("sh")
        .arg("-c")
        .arg(command)
        .output()
        .map_err(|e| format!("Failed to run command: {}", e))?;

    let stdout = String::from_utf8_lossy(&output.stdout).to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).to_string();

    if !output.status.success() {
        return Err(format!("Command exited with code {}: {}", output.status.code().unwrap_or(-1), stderr));
    }

    Ok(stdout)
}

// ── search_web ──────────────────────────────────────────────────

fn execute_search_web(arguments: &Value) -> Result<String, String> {
    let url = arguments["url"]
        .as_str()
        .ok_or("Missing 'url' argument")?;

    if !url.starts_with("https://") {
        return Err("Only HTTPS URLs are allowed for security".into());
    }

    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .user_agent("Pointer/1.0")
        .build()
        .map_err(|e| format!("HTTP client error: {}", e))?;

    let response = client
        .get(url)
        .send()
        .map_err(|e| format!("Request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP {}", response.status()));
    }

    let body = response.text().map_err(|e| format!("Failed to read response: {}", e))?;
    // Truncate to avoid massive responses
    let truncated = if body.len() > 10000 {
        format!("{}... [truncated {} chars]", &body[..10000], body.len())
    } else {
        body
    };

    Ok(truncated)
}

fn frontmost_pid() -> Result<i32, String> {
    let provider = accessibility::create_provider();
    provider.frontmost_pid().ok_or("Could not determine frontmost application".to_string())
}

// ── Mock executor for tests ─────────────────────────────────────

pub struct MockExecutor;

impl ToolExecutor for MockExecutor {
    fn execute(&self, tool_name: &str, _arguments: &Value) -> Result<String, String> {
        match tool_name {
            "edit_selected_text" => Ok("Text replaced (mock)".into()),
            "get_selected_text" => Ok("Mock selected text".into()),
            "read_file" => Ok("Mock file contents".into()),
            "write_file" => Ok("Mock file written".into()),
            "run_terminal_command" => Ok("Mock command output".into()),
            "search_web" => Ok("Mock web search results".into()),
            _ => Err(format!("Unknown tool: {}", tool_name)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_mock_executor_edit() {
        let exec = MockExecutor;
        let result = exec.execute("edit_selected_text", &json!({"new_text": "test"}));
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), "Text replaced (mock)");
    }

    #[test]
    fn test_mock_executor_read() {
        let exec = MockExecutor;
        let result = exec.execute("read_file", &json!({"path": "test.txt"}));
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), "Mock file contents");
    }

    #[test]
    fn test_mock_executor_unknown() {
        let exec = MockExecutor;
        let result = exec.execute("unknown_tool", &json!({}));
        assert!(result.is_err());
    }

    #[test]
    fn test_execute_edit_missing_new_text() {
        let result = execute_edit_selected_text(&json!({}));
        assert!(result.is_err());
    }

    #[test]
    fn test_execute_read_missing_path() {
        let result = execute_read_file(&json!({}));
        assert!(result.is_err());
    }

    #[test]
    fn test_mock_executor_write_file() {
        let exec = MockExecutor;
        let result = exec.execute("write_file", &json!({"path": "test.txt", "content": "hello"}));
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), "Mock file written");
    }

    #[test]
    fn test_mock_executor_terminal_command() {
        let exec = MockExecutor;
        let result = exec.execute("run_terminal_command", &json!({"command": "ls"}));
        assert!(result.is_ok());
    }

    #[test]
    fn test_mock_executor_search_web() {
        let exec = MockExecutor;
        let result = exec.execute("search_web", &json!({"url": "https://example.com"}));
        assert!(result.is_ok());
    }

    #[test]
    fn test_execute_write_missing_path() {
        let result = execute_write_file(&json!({"content": "hello"}));
        assert!(result.is_err());
    }

    #[test]
    fn test_execute_command_safe_listed() {
        let result = execute_run_terminal_command(&json!({"command": "whoami"}));
        // Will fail because there's no actual test runner, but should be the "safe" path
        // The error should be about execution, not about the command being blocked
        if let Err(e) = result {
            assert!(!e.contains("not in the allowed list"), "safe command should not be rejected: {}", e);
        }
    }

    #[test]
    fn test_execute_search_web_missing_url() {
        let result = execute_search_web(&json!({}));
        assert!(result.is_err());
    }

    #[test]
    fn test_execute_search_web_rejects_http() {
        let result = execute_search_web(&json!({"url": "http://example.com"}));
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("HTTPS"));
    }
}
