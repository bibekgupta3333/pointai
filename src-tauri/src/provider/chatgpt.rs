use std::sync::LazyLock;

use super::{ModelInfo, Provider, ProviderHttpRequest, ProviderKind};

pub struct ChatGptProvider;

static MODEL_DEFS: &[(&str, &str, u64, bool)] = &[
    ("gpt-4o", "GPT-4o", 128_000, true),
    ("gpt-4o-mini", "GPT-4o Mini", 128_000, true),
    ("gpt-4-turbo", "GPT-4 Turbo", 128_000, true),
    ("gpt-4", "GPT-4", 8_192, true),
    ("gpt-3.5-turbo", "GPT-3.5 Turbo", 16_385, true),
];

pub(crate) static MODELS: LazyLock<Vec<ModelInfo>> =
    LazyLock::new(|| super::models_from_static(MODEL_DEFS));

impl Provider for ChatGptProvider {
    fn id(&self) -> &str { "chatgpt" }
    fn label(&self) -> &str { "ChatGPT" }
    fn kind(&self) -> ProviderKind { ProviderKind::HttpApi }
    fn default_model(&self) -> &str { "gpt-4o" }
    fn available_models(&self) -> &[ModelInfo] { &MODELS }
    fn supports_images(&self) -> bool { true }
    fn supports_session(&self) -> bool { true }
    fn supports_agent_mode(&self) -> bool { true }

    fn build_chat_request(&self, prompt: &str, model: &str, api_key: &str) -> ProviderHttpRequest {
        ProviderHttpRequest {
            url: "https://api.openai.com/v1/chat/completions".into(),
            method: "POST".into(),
            headers: vec![
                ("Authorization".into(), format!("Bearer {}", api_key)),
                ("Content-Type".into(), "application/json".into()),
            ],
            body: serde_json::json!({
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "stream": true,
                "max_tokens": 4096,
            }),
            stream: true,
        }
    }
}
