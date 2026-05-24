use super::{Message, MessageRole};

const ESTIMATED_TOKENS_PER_CHAR: f64 = 0.25; // ~4 chars per token

fn estimate_tokens(text: &str) -> usize {
    (text.len() as f64 * ESTIMATED_TOKENS_PER_CHAR).ceil() as usize
}

fn estimate_message_tokens(msg: &Message) -> usize {
    estimate_tokens(&msg.content)
}

/// Truncate messages to fit within max_tokens budget.
/// Preserves the system message, first user message, and last assistant response.
pub fn truncate_for_budget(messages: &[Message], max_tokens: usize) -> Vec<Message> {
    if messages.is_empty() {
        return Vec::new();
    }

    let total: usize = messages.iter().map(estimate_message_tokens).sum();
    if total <= max_tokens {
        return messages.to_vec();
    }

    let mut preserved: Vec<&Message> = Vec::new();

    // Always keep system messages
    for msg in messages.iter().filter(|m| m.role == MessageRole::System) {
        preserved.push(msg);
    }

    // Keep first user message (has screenshot context)
    if let Some(first_user) = messages.iter().find(|m| m.role == MessageRole::User) {
        if !preserved.iter().any(|p| p.timestamp == first_user.timestamp) {
            preserved.push(first_user);
        }
    }

    // Keep last assistant response
    if let Some(last_assistant) = messages.iter().rev().find(|m| m.role == MessageRole::Assistant) {
        if !preserved.iter().any(|p| p.timestamp == last_assistant.timestamp) {
            preserved.push(last_assistant);
        }
    }

    // Fill remaining budget with messages from newest to oldest (excluding already preserved)
    let mut budget = max_tokens.saturating_sub(
        preserved.iter().map(|m| estimate_message_tokens(m)).sum::<usize>(),
    );

    // Add messages from newest to oldest
    let mut rest: Vec<&Message> = messages
        .iter()
        .filter(|m| !preserved.iter().any(|p| p.timestamp == m.timestamp))
        .collect();
    rest.sort_by(|a, b| b.timestamp.cmp(&a.timestamp));

    for msg in &rest {
        let tokens = estimate_message_tokens(msg);
        if tokens <= budget {
            preserved.push(msg);
            budget = budget.saturating_sub(tokens);
        }
    }

    // Restore original order
    let mut result: Vec<Message> = messages
        .iter()
        .filter(|m| preserved.iter().any(|p| p.timestamp == m.timestamp))
        .cloned()
        .collect();

    if result.is_empty() {
        result = messages.to_vec();
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn msg(role: MessageRole, content: &str, ts: u64) -> Message {
        Message {
            role,
            content: content.to_string(),
            timestamp: ts,
        }
    }

    #[test]
    fn test_no_truncation_when_under_budget() {
        let msgs = vec![
            msg(MessageRole::User, "hello", 1),
            msg(MessageRole::Assistant, "hi there", 2),
        ];
        let result = truncate_for_budget(&msgs, 1000);
        assert_eq!(result.len(), 2);
    }

    #[test]
    fn test_truncation_preserves_first_and_last() {
        let msgs = vec![
            msg(MessageRole::User, "first message with screenshot context", 1),
            msg(MessageRole::Assistant, "middle response", 2),
            msg(MessageRole::User, "another query", 3),
            msg(MessageRole::Assistant, "another response", 4),
            msg(MessageRole::User, "last query", 5),
            msg(MessageRole::Assistant, "last response that should be preserved", 6),
        ];
        let result = truncate_for_budget(&msgs, 5);
        assert!(result.iter().any(|m| m.timestamp == 1), "first user msg preserved");
        assert!(result.iter().any(|m| m.timestamp == 6), "last assistant preserved");
    }

    #[test]
    fn test_empty_input() {
        assert!(truncate_for_budget(&[], 1000).is_empty());
    }

    #[test]
    fn test_keeps_system_message() {
        let msgs = vec![
            msg(MessageRole::System, "you are a helpful assistant", 0),
            msg(MessageRole::User, "hello", 1),
            msg(MessageRole::Assistant, "hi", 2),
        ];
        let result = truncate_for_budget(&msgs, 2);
        assert!(result.iter().any(|m| m.role == MessageRole::System));
    }
}
