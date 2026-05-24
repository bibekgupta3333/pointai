pub mod approval;
pub mod executor;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::error::{AppError, codes};

// ── Tool system ─────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolDefinition {
    pub name: String,
    pub description: String,
    pub parameters: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCall {
    pub id: String,
    pub name: String,
    pub arguments: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolResult {
    pub tool_call_id: String,
    pub name: String,
    pub output: String,
    pub success: bool,
}

pub fn default_tools() -> Vec<ToolDefinition> {
    vec![
        ToolDefinition {
            name: "edit_selected_text".into(),
            description: "Replace the currently selected text in the frontmost application with new text. Use this to correct grammar, rewrite sentences, or apply formatting changes.".into(),
            parameters: serde_json::json!({
                "type": "object",
                "properties": {
                    "new_text": {
                        "type": "string",
                        "description": "The replacement text"
                    }
                },
                "required": ["new_text"]
            }),
        },
        ToolDefinition {
            name: "get_selected_text".into(),
            description: "Get the currently selected text from the frontmost application. Returns the text content and the active app name.".into(),
            parameters: serde_json::json!({
                "type": "object",
                "properties": {},
                "required": []
            }),
        },
        ToolDefinition {
            name: "read_file".into(),
            description: "Read the contents of a file from the user's home directory or .pointer folder.".into(),
            parameters: serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {
                        "type": "string",
                        "description": "Relative path from home directory (e.g., 'Documents/notes.txt')"
                    }
                },
                "required": ["path"]
            }),
        },
        ToolDefinition {
            name: "write_file".into(),
            description: "Write content to a file under the user's home directory. Creates parent directories if needed. Asks for confirmation before overwriting existing files.".into(),
            parameters: serde_json::json!({
                "type": "object",
                "properties": {
                    "path": {
                        "type": "string",
                        "description": "Relative path from home directory (e.g., 'Documents/notes.txt')"
                    },
                    "content": {
                        "type": "string",
                        "description": "The content to write to the file"
                    }
                },
                "required": ["path", "content"]
            }),
        },
        ToolDefinition {
            name: "run_terminal_command".into(),
            description: "Run a shell command and return its output. Limited to safe commands: ls, cat, pwd, echo, whoami, date, which, head, tail, wc, sort, uniq, grep, find, diff, stat, du, df, ps, env, printenv. Destructive commands (rm, sudo, chmod, curl, wget, mkdir, touch) require explicit user confirmation.".into(),
            parameters: serde_json::json!({
                "type": "object",
                "properties": {
                    "command": {
                        "type": "string",
                        "description": "The shell command to run"
                    }
                },
                "required": ["command"]
            }),
        },
        ToolDefinition {
            name: "search_web".into(),
            description: "Search the web by making an HTTP GET request to a URL and returning the response text. Read-only, no data modification.".into(),
            parameters: serde_json::json!({
                "type": "object",
                "properties": {
                    "url": {
                        "type": "string",
                        "description": "The URL to fetch (must be https://)"
                    }
                },
                "required": ["url"]
            }),
        },
    ]
}

// ── Agent loop ─────────────────────────────────────────────────

/// Run an agent loop: send request with tools, parse tool_calls, execute,
/// feed results back, repeat until no more tool_calls or max turns.
pub fn run_agent_loop(
    provider_id: &str,
    api_key: &str,
    model: &str,
    prompt: &str,
    _cancel_flag: Arc<AtomicBool>,
    executor: &dyn executor::ToolExecutor,
    on_chunk: &mut dyn FnMut(&str),
    on_tool_activity: &mut dyn FnMut(&str, &str, Option<&str>),
) -> Result<String, AppError> {
    let tools = default_tools();
    let mut messages = vec![serde_json::json!({
        "role": "user",
        "content": prompt
    })];

    let max_turns: usize = 10;
    let mut full_output = String::new();

    for _turn in 0..max_turns {
        if _cancel_flag.load(Ordering::SeqCst) {
            return Err(AppError::new(codes::CANCELLED)
                .message("Agent was cancelled by user").recoverable(true));
        }

        let request = build_agent_request(provider_id, &messages, &tools, model, api_key)?;
        let response = send_agent_request(&request)?;

        // Parse the response for tool calls
        let (text, tool_calls) = parse_agent_response(provider_id, &response)?;

        if !text.is_empty() {
            on_chunk(&text);
            full_output.push_str(&text);
            messages.push(serde_json::json!({
                "role": "assistant",
                "content": text
            }));
        }

        if tool_calls.is_empty() {
            // No tool calls — we have the final answer
            break;
        }

        // Execute tool calls
        for tc in &tool_calls {
            messages.push(serde_json::json!({
                "role": "assistant",
                "content": null,
                "tool_calls": [{
                    "id": tc.id,
                    "type": "function",
                    "function": {
                        "name": tc.name,
                        "arguments": tc.arguments.to_string()
                    }
                }]
            }));

            on_tool_activity(&tc.name, "running", None);

            let result = executor.execute(&tc.name, &tc.arguments);
            let output = match &result {
                Ok(r) => r.clone(),
                Err(e) => format!("Error: {}", e),
            };
            let status = if result.is_ok() { "completed" } else { "failed" };
            on_tool_activity(&tc.name, status, Some(&output));

            messages.push(serde_json::json!({
                "role": "tool",
                "tool_call_id": tc.id,
                "content": output
            }));

            on_chunk(&format!("\n[Tool: {} → {}]\n", tc.name, if result.is_ok() { "OK" } else { "Failed" }));
        }
    }

    Ok(full_output)
}

// ── Request building ────────────────────────────────────────────

fn build_agent_request(
    provider_id: &str,
    messages: &[serde_json::Value],
    tools: &[ToolDefinition],
    model: &str,
    api_key: &str,
) -> Result<ProviderAgentRequest, AppError> {
    match provider_id {
        "chatgpt" => Ok(build_openai_request(messages, tools, model, api_key)),
        "claude" => Ok(build_anthropic_request(messages, tools, model, api_key)),
        "gemini" => {
            // Gemini doesn't support agent mode in our impl
            Err(AppError::new("AGENT_NOT_SUPPORTED")
                .message("Gemini does not support agent mode with tools")
                .recoverable(true))
        }
        _ => Err(AppError::new(codes::UNSUPPORTED_PROVIDER)
            .message(format!("{} does not support agent mode", provider_id))
            .recoverable(true)),
    }
}

fn build_openai_request(
    messages: &[serde_json::Value],
    tools: &[ToolDefinition],
    model: &str,
    api_key: &str,
) -> ProviderAgentRequest {
    let tool_specs: Vec<serde_json::Value> = tools
        .iter()
        .map(|t| {
            serde_json::json!({
                "type": "function",
                "function": {
                    "name": t.name,
                    "description": t.description,
                    "parameters": t.parameters
                }
            })
        })
        .collect();

    let body = serde_json::json!({
        "model": model,
        "messages": messages,
        "tools": tool_specs,
        "tool_choice": "auto",
        "max_tokens": 4096,
    });

    ProviderAgentRequest {
        url: "https://api.openai.com/v1/chat/completions".into(),
        headers: vec![
            ("Authorization".into(), format!("Bearer {}", api_key)),
            ("Content-Type".into(), "application/json".into()),
        ],
        body: serde_json::to_string(&body).unwrap_or_default(),
    }
}

fn build_anthropic_request(
    messages: &[serde_json::Value],
    tools: &[ToolDefinition],
    model: &str,
    api_key: &str,
) -> ProviderAgentRequest {
    // Anthropic uses a specific format for tools
    let tool_specs: Vec<serde_json::Value> = tools
        .iter()
        .map(|t| {
            serde_json::json!({
                "name": t.name,
                "description": t.description,
                "input_schema": t.parameters
            })
        })
        .collect();

    // Convert messages to Anthropic format
    let anthropic_messages: Vec<serde_json::Value> = messages
        .iter()
        .map(|m| {
            let role = m["role"].as_str().unwrap_or("user");
            if role == "tool" {
                serde_json::json!({
                    "role": "user",
                    "content": [{
                        "type": "tool_result",
                        "tool_use_id": m["tool_call_id"],
                        "content": m["content"]
                    }]
                })
            } else {
                serde_json::json!({
                    "role": role,
                    "content": [{
                        "type": "text",
                        "text": m["content"]
                    }]
                })
            }
        })
        .collect();

    let body = serde_json::json!({
        "model": model,
        "max_tokens": 4096,
        "messages": anthropic_messages,
        "tools": tool_specs,
    });

    ProviderAgentRequest {
        url: "https://api.anthropic.com/v1/messages".into(),
        headers: vec![
            ("x-api-key".into(), api_key.to_string()),
            ("anthropic-version".into(), "2023-06-01".into()),
            ("Content-Type".into(), "application/json".into()),
        ],
        body: serde_json::to_string(&body).unwrap_or_default(),
    }
}

pub struct ProviderAgentRequest {
    url: String,
    headers: Vec<(String, String)>,
    body: String,
}

fn send_agent_request(
    req: &ProviderAgentRequest,
) -> Result<String, AppError> {
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| AppError::new("HTTP_CLIENT_ERROR").debug(e.to_string()))?;

    let mut http_req = client.post(&req.url);
    for (name, value) in &req.headers {
        http_req = http_req.header(name.as_str(), value.as_str());
    }
    http_req = http_req.body(req.body.clone());

    let response = http_req.send().map_err(|e| {
        AppError::new("API_ERROR")
            .message(format!("Agent request failed: {}", e))
            .recoverable(true)
    })?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().unwrap_or_default();
        return Err(AppError::new("API_ERROR")
            .message(format!("API returned HTTP {}: {}", status, body))
            .recoverable(true));
    }

    response.text().map_err(|e| {
        AppError::new("API_ERROR")
            .message(format!("Failed to read response: {}", e))
            .recoverable(true)
    })
}

// ── Response parsing ────────────────────────────────────────────

/// Parse an agent response into (text_content, tool_calls).
fn parse_agent_response(
    provider_id: &str,
    body: &str,
) -> Result<(String, Vec<ToolCall>), AppError> {
    match provider_id {
        "chatgpt" => parse_openai_response(body),
        "claude" => parse_anthropic_response(body),
        _ => Err(AppError::new("UNSUPPORTED_PROVIDER")
            .message(format!("Cannot parse agent response for {}", provider_id))
            .recoverable(true)),
    }
}

fn parse_openai_response(body: &str) -> Result<(String, Vec<ToolCall>), AppError> {
    let val: serde_json::Value = serde_json::from_str(body).map_err(|e| {
        AppError::new("PARSE_ERROR")
            .message(format!("Failed to parse OpenAI response: {}", e))
            .recoverable(true)
    })?;

    let choice = &val["choices"][0];
    let message = &choice["message"];
    let text = message["content"].as_str().unwrap_or("").to_string();

    let mut tool_calls = Vec::new();
    if let Some(calls) = message["tool_calls"].as_array() {
        for call in calls {
            if let (Some(id), Some(name), Some(args)) = (
                call["id"].as_str(),
                call["function"]["name"].as_str(),
                call["function"]["arguments"].as_str(),
            ) {
                if let Ok(args_val) = serde_json::from_str::<serde_json::Value>(args) {
                    tool_calls.push(ToolCall {
                        id: id.to_string(),
                        name: name.to_string(),
                        arguments: args_val,
                    });
                }
            }
        }
    }

    Ok((text, tool_calls))
}

fn parse_anthropic_response(body: &str) -> Result<(String, Vec<ToolCall>), AppError> {
    let val: serde_json::Value = serde_json::from_str(body).map_err(|e| {
        AppError::new("PARSE_ERROR")
            .message(format!("Failed to parse Anthropic response: {}", e))
            .recoverable(true)
    })?;

    let mut text = String::new();
    let mut tool_calls = Vec::new();

    if let Some(content) = val["content"].as_array() {
        for block in content {
            match block["type"].as_str() {
                Some("text") => {
                    text.push_str(block["text"].as_str().unwrap_or(""));
                }
                Some("tool_use") => {
                    if let (Some(id), Some(name)) = (
                        block["id"].as_str(),
                        block["name"].as_str(),
                    ) {
                        tool_calls.push(ToolCall {
                            id: id.to_string(),
                            name: name.to_string(),
                            arguments: block["input"].clone(),
                        });
                    }
                }
                _ => {}
            }
        }
    }

    Ok((text, tool_calls))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_tools_non_empty() {
        let tools = default_tools();
        assert!(!tools.is_empty(), "should have at least one tool");
        assert!(tools.iter().any(|t| t.name == "edit_selected_text"));
        assert!(tools.iter().any(|t| t.name == "get_selected_text"));
        assert!(tools.iter().any(|t| t.name == "read_file"));
        assert!(tools.iter().any(|t| t.name == "write_file"));
        assert!(tools.iter().any(|t| t.name == "run_terminal_command"));
        assert!(tools.iter().any(|t| t.name == "search_web"));
    }

    #[test]
    fn test_tool_has_required_params() {
        let tools = default_tools();
        let edit = tools.iter().find(|t| t.name == "edit_selected_text").unwrap();
        assert_eq!(edit.parameters["required"][0], "new_text");
        let write = tools.iter().find(|t| t.name == "write_file").unwrap();
        assert_eq!(write.parameters["required"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn test_parse_openai_no_tool_calls() {
        let body = r#"{"choices":[{"message":{"role":"assistant","content":"Hello"}}]}"#;
        let (text, calls) = parse_openai_response(body).unwrap();
        assert_eq!(text, "Hello");
        assert!(calls.is_empty());
    }

    #[test]
    fn test_parse_openai_with_tool_calls() {
        let body = r#"{"choices":[{"message":{"role":"assistant","content":null,"tool_calls":[{"id":"call_1","type":"function","function":{"name":"edit_selected_text","arguments":"{\"new_text\":\"corrected\"}"}}]}}]}"#;
        let (text, calls) = parse_openai_response(body).unwrap();
        assert_eq!(text, "");
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].name, "edit_selected_text");
        assert_eq!(calls[0].arguments["new_text"], "corrected");
    }

    #[test]
    fn test_parse_anthropic_no_tool_calls() {
        let body = r#"{"content":[{"type":"text","text":"Hello"}],"stop_reason":"end_turn"}"#;
        let (text, calls) = parse_anthropic_response(body).unwrap();
        assert_eq!(text, "Hello");
        assert!(calls.is_empty());
    }

    #[test]
    fn test_parse_openai_null_content() {
        let body = r#"{"choices":[{"message":{"role":"assistant","content":null}}]}"#;
        let (text, calls) = parse_openai_response(body).unwrap();
        assert_eq!(text, "");
        assert!(calls.is_empty());
    }

    #[test]
    fn test_parse_openai_empty_tool_calls() {
        let body = r#"{"choices":[{"message":{"role":"assistant","content":"no tools","tool_calls":[]}}]}"#;
        let (text, calls) = parse_openai_response(body).unwrap();
        assert_eq!(text, "no tools");
        assert!(calls.is_empty());
    }

    #[test]
    fn test_parse_openai_malformed_json() {
        let result = parse_openai_response("not json");
        assert!(result.is_err());
    }

    #[test]
    fn test_parse_anthropic_empty_content() {
        let body = r#"{"content":[],"stop_reason":"end_turn"}"#;
        let (text, calls) = parse_anthropic_response(body).unwrap();
        assert_eq!(text, "");
        assert!(calls.is_empty());
    }

    #[test]
    fn test_parse_anthropic_unknown_block_type() {
        let body = r#"{"content":[{"type":"unknown","data":"test"}],"stop_reason":"end_turn"}"#;
        let (text, calls) = parse_anthropic_response(body).unwrap();
        assert_eq!(text, "");
        assert!(calls.is_empty());
    }

    #[test]
    fn test_parse_anthropic_with_tool_use() {
        let body = r#"{"content":[{"type":"text","text":"I'll fix that."},{"type":"tool_use","id":"toolu_1","name":"edit_selected_text","input":{"new_text":"corrected"}}],"stop_reason":"tool_use"}"#;
        let (text, calls) = parse_anthropic_response(body).unwrap();
        assert_eq!(text, "I'll fix that.");
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].name, "edit_selected_text");
        assert_eq!(calls[0].arguments["new_text"], "corrected");
    }
}
