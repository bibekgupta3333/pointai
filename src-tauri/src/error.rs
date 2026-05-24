use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppError {
    pub code: String,
    pub message: String,
    pub recoverable: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub suggested_actions: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub debug: Option<String>,
}

impl AppError {
    pub fn new(code: impl Into<String>) -> Self {
        Self {
            code: code.into(),
            message: String::new(),
            recoverable: false,
            suggested_actions: Vec::new(),
            debug: None,
        }
    }

    pub fn message(mut self, msg: impl Into<String>) -> Self {
        self.message = msg.into();
        self
    }

    pub fn recoverable(mut self, val: bool) -> Self {
        self.recoverable = val;
        self
    }

    pub fn suggest(mut self, actions: Vec<impl Into<String>>) -> Self {
        self.suggested_actions = actions.into_iter().map(Into::into).collect();
        self
    }

    pub fn debug(mut self, d: impl Into<String>) -> Self {
        self.debug = Some(d.into());
        self
    }
}

impl std::fmt::Display for AppError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "[{}] {}", self.code, self.message)
    }
}

impl std::error::Error for AppError {}

#[allow(dead_code)]
pub mod codes {
    pub const STORAGE_SETUP_FAILED: &str = "STORAGE_SETUP_FAILED";
    pub const SETTINGS_LOAD_FAILED: &str = "SETTINGS_LOAD_FAILED";
    pub const SETTINGS_SAVE_FAILED: &str = "SETTINGS_SAVE_FAILED";
    pub const PROVIDER_NOT_FOUND: &str = "PROVIDER_NOT_FOUND";
    pub const PROVIDER_SPAWN_FAILED: &str = "PROVIDER_SPAWN_FAILED";
    pub const CONTEXT_CAPTURE_FAILED: &str = "CONTEXT_CAPTURE_FAILED";
    pub const SESSION_NOT_FOUND: &str = "SESSION_NOT_FOUND";
    pub const SESSION_SAVE_FAILED: &str = "SESSION_SAVE_FAILED";
    pub const PATH_NOT_ALLOWED: &str = "PATH_NOT_ALLOWED";
    pub const REGION_CAPTURE_FAILED: &str = "REGION_CAPTURE_FAILED";
    pub const REGION_CANCELLED: &str = "REGION_CANCELLED";
    pub const PROVIDER_TIMEOUT: &str = "PROVIDER_TIMEOUT";
    pub const CANCELLED: &str = "CANCELLED";
    pub const PROVIDER_NO_STDOUT: &str = "PROVIDER_NO_STDOUT";
    pub const UNSUPPORTED_PROVIDER: &str = "UNSUPPORTED_PROVIDER";
    pub const INTERNAL_ERROR: &str = "INTERNAL_ERROR";
    pub const KEYCHAIN_UNAVAILABLE: &str = "KEYCHAIN_UNAVAILABLE";
    pub const KEYCHAIN_ERROR: &str = "KEYCHAIN_ERROR";
    pub const CREDENTIAL_SAVE_FAILED: &str = "CREDENTIAL_SAVE_FAILED";
    pub const CREDENTIAL_DELETE_FAILED: &str = "CREDENTIAL_DELETE_FAILED";
    pub const WINDOW_NOT_FOUND: &str = "WINDOW_NOT_FOUND";
    pub const WINDOW_OPERATION_FAILED: &str = "WINDOW_OPERATION_FAILED";
    pub const SUGGESTION_NOT_FOUND: &str = "SUGGESTION_NOT_FOUND";
    pub const COMMAND_ERROR: &str = "COMMAND_ERROR";
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_builder() {
        let err = AppError::new("TEST_ERROR")
            .message("something broke")
            .recoverable(true)
            .suggest(vec!["try again", "restart"])
            .debug("test debug");

        assert_eq!(err.code, "TEST_ERROR");
        assert_eq!(err.message, "something broke");
        assert!(err.recoverable);
        assert_eq!(err.suggested_actions.len(), 2);
        assert_eq!(err.debug.unwrap(), "test debug");
    }

    #[test]
    fn test_error_display() {
        let err = AppError::new("ERR").message("fail");
        assert_eq!(format!("{}", err), "[ERR] fail");
    }

    #[test]
    fn test_error_serialization() {
        let err = AppError::new("ERR").message("fail");
        let json = serde_json::to_value(&err).unwrap();
        assert_eq!(json["code"], "ERR");
        assert_eq!(json["message"], "fail");
        assert_eq!(json["recoverable"], false);
    }
}
