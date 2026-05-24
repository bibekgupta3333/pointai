use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;

use crate::error::AppError;

pub struct TtsPlayer {
    running: Arc<AtomicBool>,
}

impl TtsPlayer {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn speak(&self, text: &str) -> Result<(), AppError> {
        if self.running.load(Ordering::SeqCst) {
            return Ok(()); // already speaking
        }
        self.running.store(true, Ordering::SeqCst);

        let running = self.running.clone();
        let clean = strip_markdown_for_speech(text);
        thread::spawn(move || {
            let result = Command::new("say")
                .arg(&clean)
                .output();
            running.store(false, Ordering::SeqCst);
            if let Err(e) = result {
                eprintln!("[pointer] tts: say command failed: {}", e);
            }
        });

        Ok(())
    }

    pub fn stop(&self) {
        self.running.store(false, Ordering::SeqCst);
        let _ = Command::new("killall").arg("say").output();
    }

    pub fn is_speaking(&self) -> bool {
        self.running.load(Ordering::SeqCst)
    }
}

fn strip_markdown_for_speech(text: &str) -> String {
    text.lines()
        .filter(|line| {
            !line.trim_start().starts_with("```")
                && !line.trim_start().starts_with('#')
                && !line.trim_start().starts_with('|')
                && !line.trim_start().starts_with('-')
                && !line.trim_start().starts_with('*')
        })
        .map(|line| {
            line.replace(['*', '`', '_', '~', '>', '['], "")
                .trim()
                .to_string()
        })
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(". ")
}
