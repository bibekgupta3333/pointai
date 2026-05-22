use std::process::{Command, Stdio};

use super::Provider;

pub struct OpenCodeProvider;

impl Provider for OpenCodeProvider {
    fn id(&self) -> &str {
        "opencode"
    }

    fn label(&self) -> &str {
        "OpenCode"
    }

    fn build_command(&self, prompt: &str) -> Command {
        let mut cmd = Command::new("opencode");
        cmd.arg("run");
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
