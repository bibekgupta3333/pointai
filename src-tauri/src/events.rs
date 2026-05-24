#![allow(dead_code)]

pub const EVENT_STATE: &str = "pointer://state";
pub const EVENT_CONTEXT_READY: &str = "pointer://context-ready";
pub const EVENT_PROVIDER_START: &str = "pointer://provider-start";
pub const EVENT_PROVIDER_CHUNK: &str = "pointer://provider-chunk";
pub const EVENT_PROVIDER_DONE: &str = "pointer://provider-done";
pub const EVENT_PROVIDER_ERROR: &str = "pointer://provider-error";
pub const EVENT_SESSION_UPDATED: &str = "pointer://session-updated";
pub const EVENT_WINDOW_MODE: &str = "pointer://window-mode";
pub const EVENT_DIAGNOSTIC: &str = "pointer://diagnostic";
pub const EVENT_TOOL_APPROVAL_REQUEST: &str = "tool:approval-request";
pub const EVENT_TOOL_APPROVAL_RESPONSE: &str = "tool:approval-response";
pub const EVENT_TOOL_ACTIVITY: &str = "tool:activity";
pub const EVENT_THEME_CHANGE: &str = "pointer://theme-change";
