use std::sync::LazyLock;

use super::{ModelInfo, Provider, ProviderHttpRequest, ProviderKind};

pub struct OpenRouterProvider;

static MODEL_DEFS: &[(&str, &str, u64, bool)] = &[
    ("openrouter/auto", "Auto (best model)", 200_000, true),
    ("openrouter/o3-mini", "OpenAI o3-mini", 200_000, true),
    ("openrouter/claude-sonnet-4", "Claude Sonnet 4", 200_000, true),
    ("openrouter/claude-3.5-sonnet", "Claude 3.5 Sonnet", 200_000, true),
    ("openrouter/gpt-4o", "GPT-4o", 128_000, true),
    ("openrouter/gemini-2.0-flash", "Gemini 2.0 Flash", 1_000_000, false),
];

pub(crate) static MODELS: LazyLock<Vec<ModelInfo>> =
    LazyLock::new(|| super::models_from_static(MODEL_DEFS));

impl Provider for OpenRouterProvider {
    fn id(&self) -> &str { "openrouter" }
    fn label(&self) -> &str { "OpenRouter" }
    fn kind(&self) -> ProviderKind { ProviderKind::HttpApi }
    fn default_model(&self) -> &str { "openrouter/auto" }
    fn available_models(&self) -> &[ModelInfo] { &MODELS }
    fn supports_images(&self) -> bool { true }
    fn supports_session(&self) -> bool { true }
    fn supports_agent_mode(&self) -> bool { true }

    fn build_chat_request(&self, prompt: &str, model: &str, api_key: &str) -> ProviderHttpRequest {
        ProviderHttpRequest {
            url: "https://openrouter.ai/api/v1/chat/completions".into(),
            method: "POST".into(),
            headers: vec![
                ("Authorization".into(), format!("Bearer {}", api_key)),
                ("Content-Type".into(), "application/json".into()),
                ("HTTP-Referer".into(), "https://pointer.pointer".into()),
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
