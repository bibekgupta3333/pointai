export * from "./paths.js";
export * from "./error.js";
export * from "./security.js";
export * from "./storage.js";
export * from "./settings.js";
export * from "./credentials.js";
export { createAccessibilityProvider } from "./accessibility/index.js";
export type {
  AccessibilityProvider,
  AccessibilityEvent,
  SelectionBounds,
} from "./accessibility/index.js";

// Phase 2 — Session
export {
  generateId,
  nowSecs,
  computePreview,
  toSummary,
  saveSession,
  loadSession,
  loadLastSession,
  listSessions,
  clearHistory,
} from "./session/index.js";
export type { Session, SessionMessage, SessionSummary, CapturedContext, CaptureMode, SessionStatus } from "./session/index.js";

// Phase 2 — Provider
export {
  detectProviders,
  detectProvidersAsync,
  getAdapter,
  resolveModel,
  cancelCurrentProvider,
  setActiveProvider,
  clearActiveProvider,
  getActiveSessionId,
  CLI_PROVIDERS,
  API_PROVIDERS,
} from "./provider/index.js";
export { probeProviderHealth, pingProvider } from "./provider/health.js";
export { resolveProviderChain, resolveAvailableProvider, isAuthAppError } from "./provider/router.js";
export { runCliProvider, runApiProvider } from "./provider/runner.js";
export type {
  ModelInfo,
  ProviderInfo,
  ProviderKind,
  ProviderAdapter,
  ProviderHttpRequest,
  CredentialStatusType,
  ActiveRequest,
} from "./provider/index.js";
export type { ProviderHealth } from "./provider/health.js";

// Phase 2 — Context
export { captureContext, captureRegion, captureRegionCentered, getCursorPosition } from "./context/index.js";
export { ClipboardPoller } from "./context/clipboard.js";
export type { ClipboardChangeCallback } from "./context/clipboard.js";

// Phase 2 — Prompt
export { buildTextPrompt, buildRegionPrompt } from "./prompt.js";
export type { PromptMessage, PromptContext } from "./prompt.js";
