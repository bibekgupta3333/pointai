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
}
