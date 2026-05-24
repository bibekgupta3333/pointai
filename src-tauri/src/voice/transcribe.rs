use std::io::Write;

use crate::error::AppError;

fn which_whisper() -> Option<String> {
    std::process::Command::new("which")
        .arg("whisper")
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| String::from_utf8(o.stdout).ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn base64_decode(input: &str) -> Option<Vec<u8>> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(input)
        .ok()
}

fn openai_api_key() -> Option<String> {
    let store = crate::provider::credentials::CredentialsStore::new();
    store.get("chatgpt")
}

fn transcribe_via_whisper_cli(tmp: &std::path::Path) -> Result<String, AppError> {
    let whisper_path = which_whisper()
        .ok_or_else(|| AppError::new("WHISPER_CLI_NOT_FOUND"))?;

    let output = std::process::Command::new(&whisper_path)
        .arg("-f")
        .arg(tmp.to_string_lossy().to_string())
        .arg("-otxt")
        .output()
        .map_err(|e| AppError::new("WHISPER_CLI_EXEC_FAILED")
            .message("Failed to run whisper CLI")
            .debug(e.to_string())
            .recoverable(true))?;

    if output.status.success() {
        let transcript = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !transcript.is_empty() {
            return Ok(transcript);
        }
    }

    Err(AppError::new("WHISPER_CLI_NO_OUTPUT")
        .message("whisper CLI produced no transcript")
        .recoverable(true))
}

fn transcribe_via_openai_api(tmp: &std::path::Path, api_key: &str) -> Result<String, AppError> {
    let audio_bytes = std::fs::read(tmp)
        .map_err(|e| AppError::new("AUDIO_READ_FAILED")
            .message("Failed to read audio file for API upload")
            .debug(e.to_string())
            .recoverable(true))?;

    let boundary = "----pointertranscribeboundary";
    let filename = tmp.file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("audio.wav");

    let mut body = Vec::new();
    let header = format!(
        "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{filename}\"\r\nContent-Type: audio/wav\r\n\r\n"
    );
    body.write_all(header.as_bytes()).unwrap();
    body.write_all(&audio_bytes).unwrap();
    let trailer = format!("\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\nwhisper-1\r\n--{boundary}--\r\n");
    body.write_all(trailer.as_bytes()).unwrap();

    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(|e| AppError::new("HTTP_CLIENT_ERROR")
            .debug(e.to_string()))?;

    let response = client.post("https://api.openai.com/v1/audio/transcriptions")
        .header("Authorization", format!("Bearer {}", api_key))
        .header("Content-Type", format!("multipart/form-data; boundary={boundary}"))
        .body(body)
        .send()
        .map_err(|e| AppError::new("WHISPER_API_REQUEST_FAILED")
            .message("Failed to send request to OpenAI Whisper API")
            .debug(e.to_string())
            .recoverable(true))?;

    let status = response.status();
    let body_text = response.text().unwrap_or_default();

    if !status.is_success() {
        return Err(AppError::new("WHISPER_API_ERROR")
            .message(format!("OpenAI Whisper API returned error (HTTP {status})"))
            .debug(body_text)
            .recoverable(true));
    }

    let parsed: serde_json::Value = serde_json::from_str(&body_text)
        .map_err(|e| AppError::new("WHISPER_API_PARSE_FAILED")
            .debug(e.to_string()))?;

    let transcript = parsed["text"].as_str()
        .ok_or_else(|| AppError::new("WHISPER_API_MISSING_TEXT")
            .message("OpenAI Whisper response missing 'text' field")
            .debug(body_text.clone()))?
        .trim()
        .to_string();

    Ok(transcript)
}

pub fn transcribe_audio(audio_base64: &str) -> Result<String, AppError> {
    let bytes = base64_decode(audio_base64)
        .ok_or_else(|| AppError::new("TRANSCRIBE_DECODE_FAILED")
            .message("Failed to decode audio data")
            .recoverable(true))?;

    let tmp = std::env::temp_dir().join(format!("pointer_audio_{}.wav", std::process::id()));
    let mut file = std::fs::File::create(&tmp)
        .map_err(|e| AppError::new("TRANSCRIBE_WRITE_FAILED")
            .message("Failed to write audio file")
            .debug(e.to_string())
            .recoverable(true))?;
    file.write_all(&bytes).ok();
    drop(file);

    let mut errors: Vec<String> = Vec::new();

    if which_whisper().is_some() {
        match transcribe_via_whisper_cli(&tmp) {
            Ok(text) => { let _ = std::fs::remove_file(&tmp); return Ok(text); }
            Err(e) => errors.push(format!("whisper CLI: {}", e.message)),
        }
    }

    if let Some(api_key) = openai_api_key() {
        match transcribe_via_openai_api(&tmp, &api_key) {
            Ok(text) => { let _ = std::fs::remove_file(&tmp); return Ok(text); }
            Err(e) => errors.push(format!("Whisper API: {}", e.message)),
        }
    }

    let _ = std::fs::remove_file(&tmp);

    if errors.is_empty() {
        Err(AppError::new("TRANSCRIBE_UNAVAILABLE")
            .message("Voice transcription requires OpenAI Whisper API (set openai API key) or local whisper CLI (brew install whisper-cpp)")
            .suggest(vec!["Set an OpenAI API key in Pointer settings", "Install whisper.cpp: brew install whisper-cpp", "Install OpenAI whisper: pip install openai-whisper"])
            .recoverable(true))
    } else {
        Err(AppError::new("TRANSCRIBE_FAILED")
            .message(format!("Transcription failed — {} tried", errors.join(", ")))
            .debug(errors.join("; "))
            .recoverable(true))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;

    #[test]
    fn test_base64_decode_valid() {
        let input = base64::engine::general_purpose::STANDARD.encode(b"hello");
        assert!(base64_decode(&input).is_some());
        assert_eq!(base64_decode(&input).unwrap(), b"hello");
    }

    #[test]
    fn test_base64_decode_invalid() {
        assert!(base64_decode("!@#$%").is_none());
    }

    #[test]
    fn test_base64_decode_empty() {
        assert_eq!(base64_decode(""), Some(vec![]));
    }
}
