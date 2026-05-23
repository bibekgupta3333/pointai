use std::process::{Command, Stdio};

use super::{Provider, ProviderKind, ModelInfo};

pub struct CodexProvider;

impl Provider for CodexProvider {
    fn id(&self) -> &str { "codex" }
    fn label(&self) -> &str { "Codex CLI" }
    fn kind(&self) -> ProviderKind { ProviderKind::Cli }
    fn default_model(&self) -> &str { "" }
    fn available_models(&self) -> &[ModelInfo] { &[] }
    fn supports_images(&self) -> bool { false }
    fn supports_session(&self) -> bool { false }

    fn build_command(&self, prompt: &str) -> Command {
        let mut cmd = Command::new("codex");
        cmd.arg("-p");
        cmd.arg(prompt);
        cmd.stdout(Stdio::piped());
        cmd.stderr(Stdio::null());
        cmd
    }
}
