use serde_json::Value;

/// Parse a single SSE data line and extract the text delta for a given provider.
///
/// Returns `None` for non-data lines, comments, or end-of-stream markers.
pub fn extract_delta(provider_id: &str, line: &str) -> Option<String> {
    let data = line.strip_prefix("data: ")?;
    if data.trim() == "[DONE]" {
        return None;
    }

    let val: Value = serde_json::from_str(data).ok()?;
    match provider_id {
        "chatgpt" => extract_openai(&val),
        "claude" => extract_anthropic(&val),
        "gemini" => extract_gemini(&val),
        _ => None,
    }
}

/// OpenAI chat completions SSE format:
/// data: {"choices":[{"delta":{"content":"Hello"},"index":0}]}
fn extract_openai(val: &Value) -> Option<String> {
    val["choices"][0]["delta"]["content"].as_str().map(String::from)
}

/// Anthropic messages SSE format:
/// data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}
fn extract_anthropic(val: &Value) -> Option<String> {
    if val["type"].as_str()? != "content_block_delta" {
        return None;
    }
    val["delta"]["text"].as_str().map(String::from)
}

/// Gemini streamGenerateContent format:
/// data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]}}]}
fn extract_gemini(val: &Value) -> Option<String> {
    val["candidates"][0]["content"]["parts"][0]["text"]
        .as_str()
        .map(String::from)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_openai_simple() {
        let line = r#"data: {"choices":[{"delta":{"content":"Hello"},"index":0}]}"#;
        assert_eq!(extract_delta("chatgpt", line).as_deref(), Some("Hello"));
    }

    #[test]
    fn test_openai_multi_byte() {
        let line = r#"data: {"choices":[{"delta":{"content":"世界"},"index":0}]}"#;
        assert_eq!(extract_delta("chatgpt", line).as_deref(), Some("世界"));
    }

    #[test]
    fn test_openai_done_sentinel() {
        assert_eq!(extract_delta("chatgpt", "data: [DONE]"), None);
    }

    #[test]
    fn test_anthropic_content_block_delta() {
        let line = r#"data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hello"}}"#;
        assert_eq!(extract_delta("claude", line).as_deref(), Some("Hello"));
    }

    #[test]
    fn test_anthropic_message_delta_skipped() {
        let line = r#"data: {"type":"message_delta","delta":{"stop_reason":"end_turn","stop_sequence":null}}"#;
        assert_eq!(extract_delta("claude", line), None);
    }

    #[test]
    fn test_anthropic_message_start_skipped() {
        let line = r#"data: {"type":"message_start","message":{"id":"msg_1"}}"#;
        assert_eq!(extract_delta("claude", line), None);
    }

    #[test]
    fn test_gemini_simple() {
        let line = r#"data: {"candidates":[{"content":{"parts":[{"text":"Hello"}]},"finishReason":"STOP"}]}"#;
        assert_eq!(extract_delta("gemini", line).as_deref(), Some("Hello"));
    }

    #[test]
    fn test_non_data_line() {
        assert_eq!(extract_delta("chatgpt", "event: ping"), None);
    }

    #[test]
    fn test_comment_line() {
        assert_eq!(extract_delta("chatgpt", ": some comment"), None);
    }

    #[test]
    fn test_empty_line() {
        assert_eq!(extract_delta("chatgpt", ""), None);
    }

    #[test]
    fn test_malformed_json() {
        assert_eq!(extract_delta("chatgpt", "data: not json"), None);
    }

    #[test]
    fn test_openai_multiple_choices_ignores_first() {
        let line = r#"data: {"choices":[{"delta":{"content":"Hello"},"index":0},{"delta":{"content":"World"},"index":1}]}"#;
        // Should return first choice's delta
        assert_eq!(extract_delta("chatgpt", line).as_deref(), Some("Hello"));
    }

    #[test]
    fn test_openai_finish_reason_only() {
        let line = r#"data: {"choices":[{"delta":{},"finish_reason":"stop","index":0}]}"#;
        assert_eq!(extract_delta("chatgpt", line), None);
    }

    #[test]
    fn test_anthropic_ping_event() {
        let line = r#"data: {"type":"ping"}"#;
        assert_eq!(extract_delta("claude", line), None);
    }

    #[test]
    fn test_anthropic_message_start() {
        let line = r#"data: {"type":"message_start","message":{"id":"msg_1","content":[]}}"#;
        assert_eq!(extract_delta("claude", line), None);
    }

    #[test]
    fn test_unexpected_data_prefix() {
        let line = r#"event: custom_event"#;
        assert_eq!(extract_delta("chatgpt", line), None);
    }

    #[test]
    fn test_gemini_no_candidates() {
        let line = r#"data: {}"#;
        assert_eq!(extract_delta("gemini", line), None);
    }

    #[test]
    fn test_gemini_empty_contents() {
        let line = r#"data: {"candidates":[{"content":{"parts":[]}}]}"#;
        assert_eq!(extract_delta("gemini", line), None);
    }

    #[test]
    fn test_unknown_provider_returns_none() {
        let line = r#"data: {"text":"hello"}"#;
        assert_eq!(extract_delta("unknown_provider", line), None);
    }

    #[test]
    fn test_mixed_whitespace_prefix() {
        let line = "data: {\"choices\":[{\"delta\":{\"content\":\"hi\"}}]}";
        assert_eq!(extract_delta("chatgpt", line).as_deref(), Some("hi"));
    }

    #[test]
    fn test_done_with_trailing_whitespace() {
        assert_eq!(extract_delta("chatgpt", "data: [DONE] "), None);
        assert_eq!(extract_delta("chatgpt", "data:  [DONE]"), None);
    }
}
