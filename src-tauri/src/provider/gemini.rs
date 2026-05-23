use std::sync::LazyLock;

use super::{ModelInfo, Provider, ProviderHttpRequest, ProviderKind};

pub struct GeminiProvider;

static MODEL_DEFS: &[(&str, &str, u64, bool)] = &[
    ("gemini-2.0-flash", "Gemini 2.0 Flash", 1_000_000, false),
    ("gemini-1.5-pro", "Gemini 1.5 Pro", 2_000_000, false),
    ("gemini-1.5-flash", "Gemini 1.5 Flash", 1_000_000, false),
];

pub(crate) static MODELS: LazyLock<Vec<ModelInfo>> =
    LazyLock::new(|| super::models_from_static(MODEL_DEFS));

impl Provider for GeminiProvider {
    fn id(&self) -> &str { "gemini" }
    fn label(&self) -> &str { "Gemini" }
    fn kind(&self) -> ProviderKind { ProviderKind::HttpApi }
    fn default_model(&self) -> &str { "gemini-2.0-flash" }
    fn available_models(&self) -> &[ModelInfo] { &MODELS }
    fn supports_images(&self) -> bool { true }
    fn supports_session(&self) -> bool { false }

    fn build_chat_request(&self, prompt: &str, model: &str, api_key: &str) -> ProviderHttpRequest {
        ProviderHttpRequest {
            url: format!(
                "https://generativelanguage.googleapis.com/v1beta/models/{}:streamGenerateContent?key={}",
                model, api_key
            ),
            method: "POST".into(),
            headers: vec![
                ("Content-Type".into(), "application/json".into()),
            ],
            body: serde_json::json!({
                "contents": [{
                    "parts": [{"text": prompt}]
                }]
            }),
            stream: true,
        }
    }
}
