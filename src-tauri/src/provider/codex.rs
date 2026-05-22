use std::process::{Command, Stdio};

use super::Provider;

pub struct CodexProvider;

impl Provider for CodexProvider {
    fn id(&self) -> &str {
        "codex"
    }

    fn label(&self) -> &str {
        "Codex CLI"
    }

    fn build_command(&self, prompt: &str) -> Command {
        let mut cmd = Command::new("codex");
        cmd.arg("-p");
        cmd.arg(prompt);
        cmd.stdout(Stdio::piped());
        cmd.stderr(Stdio::piped());
        cmd
    }

    fn supports_images(&self) -> bool {
        false
    }

    fn supports_session(&self) -> bool {
        false
    }
}
