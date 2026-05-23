use std::io::{BufRead, BufReader};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};
use std::time::{Duration, Instant};
use std::process::Child;

use crate::error::{AppError, codes};

const POLL_INTERVAL_MS: u64 = 500;
const DEFAULT_TIMEOUT_SECS: u64 = 120;

/// Run a provider child process with timeout and cancellation.
///
/// Spawns a reader thread for stdout; received chunks are delivered to
/// `on_chunk` on the calling thread.  Returns the full output on success
/// or a structured error on cancellation / timeout / I/O failure.
pub fn run_provider(
    mut child: Child,
    cancel_flag: Arc<AtomicBool>,
    timeout_secs: Option<u64>,
    on_chunk: &mut dyn FnMut(&str),
) -> Result<String, AppError> {
    let timeout = Duration::from_secs(timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS));
    let start = Instant::now();
    eprintln!("[pointer] provider: run_producer start, timeout={}s", timeout.as_secs());

    let stdout = child.stdout.take().ok_or_else(|| {
        AppError::new(codes::PROVIDER_NO_STDOUT)
            .message("Provider did not provide stdout")
            .recoverable(true)
    })?;

    let (tx, rx) = mpsc::channel::<Option<String>>();

    // Reader thread: reads lines, sends through channel
    let reader_cancel = cancel_flag.clone();
    std::thread::spawn(move || {
        let mut reader = BufReader::new(stdout);
        let mut line = String::new();
        loop {
            if reader_cancel.load(Ordering::SeqCst) {
                let _ = tx.send(None);
                return;
            }
            line.clear();
            match reader.read_line(&mut line) {
                Ok(0) => {
                    let _ = tx.send(None);
                    return;
                }
                Ok(_) => {
                    if tx.send(Some(line.clone())).is_err() {
                        return;
                    }
                }
                Err(_) => {
                    let _ = tx.send(None);
                    return;
                }
            }
        }
    });

    let mut full_output = String::new();

    loop {
        if cancel_flag.load(Ordering::SeqCst) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(AppError::new(codes::CANCELLED)
                .message("Request was cancelled by user")
                .recoverable(true));
        }

        if start.elapsed() > timeout {
            let _ = child.kill();
            let _ = child.wait();
            return Err(AppError::new(codes::PROVIDER_TIMEOUT)
                .message(format!(
                    "Provider did not respond within {}s",
                    timeout.as_secs()
                ))
                .recoverable(true));
        }

        match rx.recv_timeout(Duration::from_millis(POLL_INTERVAL_MS)) {
            Ok(Some(chunk)) => {
                on_chunk(&chunk);
                full_output.push_str(&chunk);
            }
            Ok(None) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => continue,
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
    }

    let _ = child.wait();
    eprintln!("[pointer] provider: run_provider done in {:.1}s, output_len={}", start.elapsed().as_secs_f64(), full_output.len());
    Ok(full_output)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::{Command, Stdio};

    #[test]
    fn test_run_echo() {
        let cancel = Arc::new(AtomicBool::new(false));
        let mut chunks = Vec::new();

        let child = Command::new("echo")
            .arg("hello world")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("echo must exist");

        let result = run_provider(child, cancel, Some(5), &mut |c| chunks.push(c.to_string()));
        assert!(result.is_ok(), "expected Ok, got {:?}", result);
        let output = result.unwrap();
        assert!(output.contains("hello world"));
        assert!(!chunks.is_empty(), "expected at least one chunk");
    }

    #[test]
    fn test_cancellation() {
        let cancel = Arc::new(AtomicBool::new(true));

        let child = Command::new("sleep")
            .arg("10")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("sleep must exist");

        let result = run_provider(child, cancel, Some(30), &mut |_| {});
        assert!(result.is_err());
        assert_eq!(result.unwrap_err().code, "CANCELLED");
    }

    #[test]
    fn test_timeout() {
        let cancel = Arc::new(AtomicBool::new(false));

        let child = Command::new("sleep")
            .arg("30")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("sleep must exist");

        let result = run_provider(child, cancel, Some(1), &mut |_| {});
        assert!(result.is_err());
        assert_eq!(result.unwrap_err().code, "PROVIDER_TIMEOUT");
    }

    #[test]
    fn test_default_timeout_does_not_kill_fast() {
        let cancel = Arc::new(AtomicBool::new(false));

        let child = Command::new("echo")
            .arg("fast")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("echo must exist");

        let result = run_provider(child, cancel, None, &mut |_| {});
        assert!(result.is_ok());
    }

    #[test]
    fn test_multi_line_output() {
        let cancel = Arc::new(AtomicBool::new(false));
        let mut chunks = Vec::new();

        let child = Command::new("printf")
            .arg("line1\nline2\nline3\n")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .spawn()
            .expect("printf must exist");

        let result = run_provider(child, cancel, Some(5), &mut |c| chunks.push(c.to_string()));
        assert!(result.is_ok());
        let output = result.unwrap();
        assert!(output.contains("line1"));
        assert!(output.contains("line3"));
        assert!(chunks.len() >= 3, "expected >= 3 chunks, got {}", chunks.len());
    }

    #[test]
    fn test_empty_stdout() {
        let cancel = Arc::new(AtomicBool::new(false));

        let child = Command::new("printf")
            .arg("")
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("printf must exist");

        let result = run_provider(child, cancel, Some(5), &mut |_| {});
        assert!(result.is_ok());
        assert_eq!(result.unwrap(), "");
    }

    #[test]
    fn test_long_output_does_not_deadlock() {
        let cancel = Arc::new(AtomicBool::new(false));
        let mut total = 0usize;

        let child = Command::new("sh")
            .arg("-c")
            .arg("for i in $(seq 1 100); do echo 'line with some content to fill buffer'; done")
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("sh must exist");

        let result = run_provider(child, cancel, Some(10), &mut |c| {
            total += c.len();
        });
        assert!(result.is_ok());
        assert!(total > 0, "expected some output from 100 lines");
    }

    #[test]
    fn test_stderr_only_does_not_hang() {
        let cancel = Arc::new(AtomicBool::new(false));

        let child = Command::new("sh")
            .arg("-c")
            .arg("echo 'error msg' >&2")
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .expect("sh must exist");

        let result = run_provider(child, cancel, Some(5), &mut |_| {});
        assert!(result.is_ok());
        // stdout is empty but that's fine — process exits cleanly
        assert_eq!(result.unwrap(), "");
    }
}
