use crate::session::{CaptureMode, MessageRole, Session};

/// ── Configuration ────────────────────────────────────────────────────
const MAX_PROMPT_LENGTH: usize = 8000;
const MAX_TEXT_LENGTH: usize = 2000;
const MAX_HISTORY: usize = 10;
const MAX_MESSAGE_LENGTH: usize = 2000;

/// ── Public API ───────────────────────────────────────────────────────
/// Build a complete prompt from a session, using mode-appropriate template
/// and safe truncation at every level.
pub fn build_prompt(session: &Session) -> String {
    let prompt = match session.mode {
        CaptureMode::Region => build_region_prompt(session),
        _ => build_text_prompt(session),
    };
    eprintln!("[pointer] prompt: build_prompt mode={:?}, prompt_len={}", session.mode, prompt.len());
    prompt
}

/// ── Templates ────────────────────────────────────────────────────────
fn build_text_prompt(session: &Session) -> String {
    let mut parts: Vec<String> = Vec::new();

    parts.push(context_header(session));

    let selected = session.context.selected_text.trim();
    if !selected.is_empty() {
        parts.push(format!("Selected text:\n{}", truncate(selected, MAX_TEXT_LENGTH)));
    }

    append_history(&mut parts, &session.messages);
    truncate_total(parts.join("\n\n"))
}

fn build_region_prompt(session: &Session) -> String {
    let mut parts: Vec<String> = Vec::new();

    parts.push(context_header(session));

    if let Some(ref path) = session.context.region_path {
        parts.push(format!("Screenshot: {}", path));
    }

    parts.push(
        "Note: A screenshot was captured but this provider does not support \
         image upload. The screenshot path is included above for reference. \
         Please describe what you see in the screenshot if applicable."
            .to_string(),
    );

    append_history(&mut parts, &session.messages);
    truncate_total(parts.join("\n\n"))
}

/// ── Helpers ──────────────────────────────────────────────────────────
fn context_header(session: &Session) -> String {
    format!(
        "App: {}\nCursor: ({}, {})",
        session.context.active_app,
        session.context.cursor_x,
        session.context.cursor_y
    )
}

fn append_history(parts: &mut Vec<String>, messages: &[crate::session::Message]) {
    if messages.is_empty() {
        return;
    }

    let recent = if messages.len() > MAX_HISTORY {
        let skipped = messages.len() - MAX_HISTORY;
        parts.push(format!("[... {} earlier messages omitted]", skipped));
        &messages[messages.len() - MAX_HISTORY..]
    } else {
        messages
    };

    for msg in recent {
        let role = match msg.role {
            MessageRole::User => "User",
            MessageRole::Assistant => "Assistant",
            MessageRole::System => "System",
        };
        let content = truncate(&msg.content, MAX_MESSAGE_LENGTH);
        parts.push(format!("{}: {}", role, content));
    }
}

fn truncate(s: &str, max: usize) -> String {
    if s.chars().count() <= max {
        return s.to_string();
    }
    let head: String = s.chars().take(max).collect();
    format!("{}... [truncated {} chars]", head, s.chars().count() - max)
}

fn truncate_total(full: String) -> String {
    if full.chars().count() <= MAX_PROMPT_LENGTH {
        return full;
    }
    let head: String = full.chars().take(MAX_PROMPT_LENGTH).collect();
    let omitted = full.chars().count() - MAX_PROMPT_LENGTH;
    format!("{}...\n[Prompt truncated: {} characters omitted]", head, omitted)
}

// ── Tests ─────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::session::{CaptureMode, CaptureSource, CapturedContext, Message, now_secs};

    fn sample_context(mode: CaptureMode) -> CapturedContext {
        CapturedContext {
            mode,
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

    fn sample_session(mode: CaptureMode, messages: Vec<Message>) -> Session {
        Session {
            id: "ses_test".into(),
            mode: mode.clone(),
            provider: "opencode".into(),
            status: crate::session::SessionStatus::Active,
            context: sample_context(mode),
            messages,
            created_at: now_secs(),
            updated_at: now_secs(),
        }
    }

    // ── Text mode ─────────────────────────────────────────────────────

    #[test]
    fn test_text_mode_includes_context() {
        let session = sample_session(CaptureMode::Text, vec![]);
        let prompt = build_prompt(&session);
        assert!(prompt.contains("Terminal"));
        assert!(prompt.contains("100"));
        assert!(prompt.contains("200"));
        assert!(prompt.contains("error: something broke"));
    }

    #[test]
    fn test_text_mode_empty_selection() {
        let mut ctx = sample_context(CaptureMode::Text);
        ctx.selected_text = String::new();
        let session = Session {
            context: ctx,
            ..sample_session(CaptureMode::Text, vec![])
        };
        let prompt = build_prompt(&session);
        assert!(prompt.contains("Terminal"));
        assert!(!prompt.contains("Selected text:"));
    }

    #[test]
    fn test_text_mode_with_history() {
        let messages = vec![
            Message {
                role: MessageRole::User,
                content: "explain this error".into(),
                timestamp: now_secs(),
            },
            Message {
                role: MessageRole::Assistant,
                content: "It's a build error.".into(),
                timestamp: now_secs(),
            },
        ];
        let session = sample_session(CaptureMode::Text, messages);
        let prompt = build_prompt(&session);
        assert!(prompt.contains("User: explain this error"));
        assert!(prompt.contains("Assistant: It's a build error."));
    }

    // ── Region mode ───────────────────────────────────────────────────

    #[test]
    fn test_region_mode_includes_note() {
        let mut ctx = sample_context(CaptureMode::Region);
        ctx.region_path = Some("/tmp/region.png".into());
        let session = Session {
            context: ctx,
            ..sample_session(CaptureMode::Region, vec![])
        };
        let prompt = build_prompt(&session);
        assert!(prompt.contains("Screenshot: /tmp/region.png"));
        assert!(prompt.contains("does not support image upload"));
    }

    #[test]
    fn test_region_mode_without_path() {
        let session = sample_session(CaptureMode::Region, vec![]);
        let prompt = build_prompt(&session);
        assert!(!prompt.contains("Screenshot:"));
        assert!(prompt.contains("does not support image upload"));
    }

    // ── Truncation ────────────────────────────────────────────────────

    #[test]
    fn test_truncate_short() {
        let s = "hello";
        assert_eq!(truncate(s, 10), "hello");
    }

    #[test]
    fn test_truncate_long() {
        let s = "a".repeat(100);
        let result = truncate(&s, 10);
        assert!(result.starts_with(&"a".repeat(10)));
        assert!(result.contains("truncated"));
        assert!(result.contains("90"));
    }

    #[test]
    fn test_truncate_total_short() {
        let s = "short text".to_string();
        assert_eq!(truncate_total(s), "short text");
    }

    #[test]
    fn test_large_selection_truncated() {
        let large = "x".repeat(MAX_TEXT_LENGTH + 500);
        let mut ctx = sample_context(CaptureMode::Text);
        ctx.selected_text = large.clone();
        let session = Session {
            context: ctx,
            ..sample_session(CaptureMode::Text, vec![])
        };
        let prompt = build_prompt(&session);
        assert!(prompt.contains("truncated"));
    }

    #[test]
    fn test_history_truncation() {
        let mut messages = Vec::new();
        for i in 0..MAX_HISTORY + 5 {
            messages.push(Message {
                role: MessageRole::User,
                content: format!("message {}", i),
                timestamp: now_secs(),
            });
        }
        let session = sample_session(CaptureMode::Text, messages);
        let prompt = build_prompt(&session);
        assert!(prompt.contains("earlier messages omitted"));
        // Only the last MAX_HISTORY should be present
        assert!(prompt.contains("message 14"));
        // message 0 should be in the omitted count
        assert!(!prompt.contains("message 0"));
    }

    // ── Edge cases ────────────────────────────────────────────────────

    #[test]
    fn test_empty_session_returns_context() {
        let session = sample_session(CaptureMode::Text, vec![]);
        let prompt = build_prompt(&session);
        assert!(!prompt.is_empty());
        assert!(prompt.contains("Terminal"));
    }

    #[test]
    fn test_total_truncation_respects_limit() {
        let large = "x".repeat(MAX_MESSAGE_LENGTH - 50);
        let messages: Vec<Message> = (0..MAX_HISTORY)
            .map(|i| Message {
                role: MessageRole::User,
                content: format!("{} {}", i, large),
                timestamp: now_secs(),
            })
            .collect();
        let session = sample_session(CaptureMode::Text, messages);
        let prompt = build_prompt(&session);
        assert!(prompt.len() < MAX_PROMPT_LENGTH + 200);
        assert!(prompt.contains("Prompt truncated"));
    }

    #[test]
    fn test_different_modes_dispatch_correctly() {
        let text_session = sample_session(CaptureMode::Text, vec![]);
        let region_session = sample_session(CaptureMode::Region, vec![]);
        let clipboard_session = sample_session(CaptureMode::Clipboard, vec![]);

        let text_prompt = build_prompt(&text_session);
        let region_prompt = build_prompt(&region_session);
        let clipboard_prompt = build_prompt(&clipboard_session);

        assert!(!text_prompt.contains("does not support image upload"));
        assert!(region_prompt.contains("does not support image upload"));
        // Clipboard and Manual fall through to text template
        assert!(!clipboard_prompt.contains("does not support image upload"));
    }
}
