use std::sync::LazyLock;

use super::{ModelInfo, Provider, ProviderHttpRequest, ProviderKind};

pub struct ClaudeProvider;

static MODEL_DEFS: &[(&str, &str, u64, bool)] = &[
    ("claude-sonnet-4-20250514", "Claude Sonnet 4", 200_000, true),
    ("claude-3-5-sonnet-20241022", "Claude 3.5 Sonnet", 200_000, true),
    ("claude-3-5-haiku-20241022", "Claude 3.5 Haiku", 200_000, true),
];

pub(crate) static MODELS: LazyLock<Vec<ModelInfo>> =
    LazyLock::new(|| super::models_from_static(MODEL_DEFS));

impl Provider for ClaudeProvider {
    fn id(&self) -> &str { "claude" }
    fn label(&self) -> &str { "Claude" }
    fn kind(&self) -> ProviderKind { ProviderKind::HttpApi }
    fn default_model(&self) -> &str { "claude-sonnet-4-20250514" }
    fn available_models(&self) -> &[ModelInfo] { &MODELS }
    fn supports_images(&self) -> bool { true }
    fn supports_session(&self) -> bool { true }
    fn supports_agent_mode(&self) -> bool { true }

    fn build_chat_request(&self, prompt: &str, model: &str, api_key: &str) -> ProviderHttpRequest {
        ProviderHttpRequest {
            url: "https://api.anthropic.com/v1/messages".into(),
            method: "POST".into(),
            headers: vec![
                ("x-api-key".into(), api_key.to_string()),
                ("anthropic-version".into(), "2023-06-01".into()),
                ("Content-Type".into(), "application/json".into()),
            ],
            body: serde_json::json!({
                "model": model,
                "max_tokens": 4096,
                "messages": [{"role": "user", "content": prompt}],
                "stream": true,
            }),
            stream: true,
        }
    }
}
