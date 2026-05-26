// All 57 Tauri command names mapped to IPC channel constants.
// Single source of truth — both backend and renderer import from here.

export const IPC = {
  // App
  INITIALIZE_APP: "app:initialize",
  GET_DIAGNOSTICS: "app:diagnostics",

  // File system
  CHECK_MTIME: "fs:check-mtime",
  READ_FILE: "fs:read-file",
  GET_HOME_DIR: "fs:get-home-dir",

  // Security
  REDACT_TEXT: "security:redact",

  // Session
  START_SESSION: "session:start",
  REPLAY_LAST_SESSION: "session:replay-last",
  LIST_SESSIONS: "session:list",
  CLEAR_HISTORY: "session:clear-history",

  // Context
  CAPTURE_CONTEXT: "context:capture",
  CAPTURE_REGION: "context:capture-region",
  CAPTURE_REGION_CENTERED: "context:capture-region-centered",
  GET_CURSOR_POSITION: "context:get-cursor-position",

  // Provider
  GET_PROVIDER_STATUS: "provider:status",
  SET_PROVIDER: "provider:set",
  SEND_MESSAGE: "provider:send-message",
  CANCEL_PROVIDER: "provider:cancel",
  GET_PROVIDER_MODELS: "provider:models",
  SET_PROVIDER_MODEL: "provider:set-model",
  PING_PROVIDER: "provider:ping",
  HEALTH_CHECK: "provider:health",

  // Accessibility
  FRONTMOST_PID: "accessibility:frontmost-pid",
  SELECTED_TEXT: "accessibility:selected-text",
  REPLACE_TEXT: "accessibility:replace-text",
  CHECK_TRUSTED: "accessibility:check-trusted",
  IS_SECURE_FIELD: "accessibility:is-secure-field",
  START_MONITORING: "accessibility:start-monitoring",
  STOP_MONITORING: "accessibility:stop-monitoring",
  HANDLE_TEXT_SELECTION: "handle_text_selection",
  TRIGGER_SELECTION_VIA_CLIPBOARD: "trigger_selection_via_clipboard",

  // Suggestion
  GET_SUGGESTION_DATA: "get_suggestion_data",
  ACCEPT_SUGGESTION: "handle_accept_suggestion",

  // Window
  TOGGLE_MINI: "toggle_mini",
  SET_DOCK_MODE: "set_dock_mode",

  // Storage/Settings
  SETTINGS_GET: "settings:get",
  SETTINGS_UPDATE: "settings:update",
  CREDENTIALS_SET: "credentials:set",
  CREDENTIALS_GET_MASKED: "credentials:get-masked",

  // Voice
  SPEAK: "voice:speak",
  STOP_SPEAKING: "voice:stop-speaking",
  IS_SPEAKING: "voice:is-speaking",
  TRANSCRIBE: "voice:transcribe",

  // Agent
  APPROVE_TOOL: "agent:approve",
  DENY_TOOL: "agent:deny",

  // Clipboard
  GET_CLIPBOARD_STATUS: "get_clipboard_status",

  // Replay
  REPLAY_STEP: "replay:step",
  REPLAY_STOP: "replay:stop",
  REPLAY_SPEED: "replay:speed",
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];
