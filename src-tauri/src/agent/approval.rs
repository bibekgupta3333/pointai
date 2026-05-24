use std::sync::{mpsc, Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::Emitter;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequest {
    pub tool_name: String,
    pub command: String,
    pub arguments: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct ToolActivityPayload {
    pub tool_name: String,
    pub status: String,
    pub output: Option<String>,
}

struct PendingApproval {
    request: ApprovalRequest,
    sender: mpsc::Sender<bool>,
    created_at: Instant,
}

#[derive(Clone)]
pub struct ApprovalState {
    inner: Arc<Mutex<Option<PendingApproval>>>,
}

impl ApprovalState {
    pub fn new() -> Self {
        Self {
            inner: Arc::new(Mutex::new(None)),
        }
    }

    /// Emit an approval request to the frontend and block until
    /// the user responds (or 30s timeout). Returns `true` if approved.
    pub fn request(
        &self,
        app_handle: &tauri::AppHandle,
        tool_name: String,
        command: String,
        arguments: Value,
    ) -> Result<bool, String> {
        let (tx, rx) = mpsc::channel();

        let request = ApprovalRequest {
            tool_name: tool_name.clone(),
            command: command.clone(),
            arguments,
        };

        {
            let mut guard = self.inner.lock().map_err(|e| format!("Lock error: {}", e))?;
            *guard = Some(PendingApproval {
                request: request.clone(),
                sender: tx,
                created_at: Instant::now(),
            });
        }

        let _ = app_handle.emit(crate::events::EVENT_TOOL_APPROVAL_REQUEST, &request);

        eprintln!(
            "[pointer] approval: waiting for user decision on '{}'",
            tool_name
        );

        match rx.recv_timeout(Duration::from_secs(30)) {
            Ok(true) => {
                eprintln!("[pointer] approval: approved");
                self.clear();
                Ok(true)
            }
            Ok(false) => {
                eprintln!("[pointer] approval: denied");
                self.clear();
                Ok(false)
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                eprintln!("[pointer] approval: timed out after 30s");
                self.clear();
                Ok(false)
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                eprintln!("[pointer] approval: channel disconnected");
                self.clear();
                Ok(false)
            }
        }
    }

    /// Send a user decision (approve=true, deny=false) to the blocked
    /// agent loop. Returns an error if no request is pending.
    pub fn respond(&self, approved: bool) -> Result<(), String> {
        let mut guard = self.inner.lock().map_err(|e| format!("Lock error: {}", e))?;
        if let Some(pending) = guard.take() {
            let _ = pending.sender.send(approved);
            Ok(())
        } else {
            Err("No pending approval request".to_string())
        }
    }

    pub fn pending(&self) -> Option<ApprovalRequest> {
        self.inner
            .lock()
            .ok()
            .and_then(|g| g.as_ref().map(|p| p.request.clone()))
    }

    fn clear(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            *guard = None;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::thread;

    #[test]
    fn test_approval_state_new_not_pending() {
        let state = ApprovalState::new();
        assert!(state.pending().is_none());
    }

    #[test]
    fn test_approval_respond_before_request_returns_error() {
        let state = ApprovalState::new();
        let result = state.respond(true);
        assert!(result.is_err());
        assert!(result.unwrap_err().contains("No pending"));
    }

    #[test]
    fn test_approval_deny_via_respond() {
        let state = ApprovalState::new();
        let state_clone = state.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(50));
            state_clone.respond(false).ok();
        });

        let (tx, rx) = mpsc::channel();
        {
            let mut guard = state.inner.lock().unwrap();
            *guard = Some(PendingApproval {
                request: ApprovalRequest {
                    tool_name: "test".into(),
                    command: "test".into(),
                    arguments: serde_json::json!({}),
                },
                sender: tx,
                created_at: Instant::now(),
            });
        }

        let result = rx.recv_timeout(Duration::from_secs(5));
        assert!(result.is_ok());
        assert!(!result.unwrap());
        assert!(state.pending().is_none());
    }

    #[test]
    fn test_approval_approve_via_respond() {
        let state = ApprovalState::new();
        let state_clone = state.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(50));
            state_clone.respond(true).ok();
        });

        let (tx, rx) = mpsc::channel();
        {
            let mut guard = state.inner.lock().unwrap();
            *guard = Some(PendingApproval {
                request: ApprovalRequest {
                    tool_name: "test".into(),
                    command: "test".into(),
                    arguments: serde_json::json!({}),
                },
                sender: tx,
                created_at: Instant::now(),
            });
        }

        let result = rx.recv_timeout(Duration::from_secs(5));
        assert!(result.is_ok());
        assert!(result.unwrap());
        assert!(state.pending().is_none());
    }

    #[test]
    fn test_approval_serialization_roundtrip() {
        let req = ApprovalRequest {
            tool_name: "run_terminal_command".into(),
            command: "rm -rf /tmp/test".into(),
            arguments: serde_json::json!({"command": "rm -rf /tmp/test"}),
        };
        let json = serde_json::to_string(&req).unwrap();
        let parsed: ApprovalRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(parsed.tool_name, "run_terminal_command");
        assert_eq!(
            parsed.arguments["command"],
            "rm -rf /tmp/test"
        );
    }

    #[test]
    fn test_pending_returns_current_request() {
        let state = ApprovalState::new();
        let (tx, _rx) = mpsc::channel();
        {
            let mut guard = state.inner.lock().unwrap();
            *guard = Some(PendingApproval {
                request: ApprovalRequest {
                    tool_name: "test".into(),
                    command: "echo hi".into(),
                    arguments: serde_json::json!({"command": "echo hi"}),
                },
                sender: tx,
                created_at: Instant::now(),
            });
        }
        let req = state.pending().unwrap();
        assert_eq!(req.tool_name, "test");
        assert_eq!(req.command, "echo hi");
    }
}
