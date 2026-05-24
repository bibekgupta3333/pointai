use serde::Serialize;

use super::credentials::CredentialsStore;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum HealthStatus {
    Ok,
    Missing,
    FormatInvalid,
    Corrupt,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProviderHealth {
    pub provider_id: String,
    pub status: HealthStatus,
    pub label: String,
}

fn validate_key_format(provider_id: &str, key: &str) -> bool {
    match provider_id {
        "chatgpt" => key.starts_with("sk-") && key.len() >= 10,
        "claude" => key.starts_with("sk-ant-") && key.len() >= 16,
        "gemini" => key.starts_with("AIza") && key.len() >= 20,
        "openrouter" => key.starts_with("sk-or-") && key.len() >= 14,
        _ => false,
    }
}

pub fn probe_provider_health() -> Vec<ProviderHealth> {
    let provider_labels: Vec<(&str, &str)> = vec![
        ("chatgpt", "ChatGPT"),
        ("claude", "Claude"),
        ("gemini", "Gemini"),
        ("openrouter", "OpenRouter"),
    ];

    let store = CredentialsStore::new();
    let mut results = Vec::with_capacity(provider_labels.len());

    for (id, label) in provider_labels {
        let status = match store.status(id) {
            super::CredentialStatus::Set | super::CredentialStatus::EnvVar => {
                match store.get(id) {
                    Some(key) => {
                        if validate_key_format(id, &key) {
                            HealthStatus::Ok
                        } else if key.len() < 8 {
                            HealthStatus::Corrupt
                        } else {
                            HealthStatus::FormatInvalid
                        }
                    }
                    None => HealthStatus::Corrupt,
                }
            }
            super::CredentialStatus::None => HealthStatus::Missing,
        };
        results.push(ProviderHealth {
            provider_id: id.to_string(),
            status,
            label: label.to_string(),
        });
    }

    results
}
