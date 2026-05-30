// All 16 Tauri event names mapped to constants.
// Single source of truth — both backend and renderer import from here.

export const EVENTS = {
  PROVIDER_START: "pointer://provider-start",
  PROVIDER_CHUNK: "pointer://provider-chunk",
  PROVIDER_DONE: "pointer://provider-done",
  PROVIDER_ERROR: "pointer://provider-error",
  SESSION_UPDATED: "pointer://session-updated",
  SELECTION_DETECTED: "pointer://selection-detected",
  HOTKEY_TRIGGERED: "pointer://hotkey-triggered",
  SETTINGS_CHANGED: "pointer://settings-changed",
  ACCESSIBILITY_CHANGED: "pointer://accessibility-changed",
  WINDOW_STATE_CHANGED: "pointer://window-state-changed",
  SUGGESTION_READY: "pointer://suggestion-ready",
  TOOL_APPROVAL_REQUIRED: "pointer://tool-approval-required",
  TOOL_EXECUTED: "pointer://tool-executed",
  TOOL_DENIED: "pointer://tool-denied",
  DOWNLOAD_PROGRESS: "pointer://download-progress",
  UPDATE_AVAILABLE: "pointer://update-available",
  UPDATE_DOWNLOAD_PROGRESS: "pointer://update-download-progress",
  UPDATE_DOWNLOADED: "pointer://update-downloaded",
  REGION_CAPTURE: "pointer://region-capture",
} as const;

export type EventName = (typeof EVENTS)[keyof typeof EVENTS];
