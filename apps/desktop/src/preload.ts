import { contextBridge, ipcRenderer } from "electron";

const electronAPI = {
  // ── App init ──
  initializeApp: () => ipcRenderer.invoke("app:initialize"),
  getDiagnostics: () => ipcRenderer.invoke("app:diagnostics"),

  // ── FS ──
  checkMtime: (path: string) => ipcRenderer.invoke("fs:check-mtime", path),
  readFile: (path: string) => ipcRenderer.invoke("fs:read-file", path),
  getHomeDir: () => ipcRenderer.invoke("fs:get-home-dir"),

  // ── Session ──
  startSession: (context: any, prompt?: string) =>
    ipcRenderer.invoke("session:start", { context, prompt }),
  replayLastSession: () => ipcRenderer.invoke("session:replay-last"),
  listSessions: (limit?: number) => ipcRenderer.invoke("session:list", { limit }),
  clearHistory: (scope: string) => ipcRenderer.invoke("session:clear-history", { scope }),
  exportSessionHtml: (sessionId: string) =>
    ipcRenderer.invoke("session:export-html", { sessionId }),
  truncateSession: (sessionId: string, maxTokens: number) =>
    ipcRenderer.invoke("session:truncate", { sessionId, maxTokens }),

  // ── Context ──
  captureContext: (mode: string) => ipcRenderer.invoke("context:capture", { mode }),
  captureRegion: (sound?: boolean) =>
    ipcRenderer.invoke("context:capture-region", { sound }),
  captureRegionCentered: (width?: number, height?: number) =>
    ipcRenderer.invoke("context:capture-region-centered", { width, height }),
  getCursorPosition: () => ipcRenderer.invoke("context:get-cursor-position"),

  // ── Provider ──
  getProviderStatus: () => ipcRenderer.invoke("provider:status"),
  setProvider: (providerId: string) => ipcRenderer.invoke("provider:set", { providerId }),
  sendMessage: (sessionId: string, message: string) =>
    ipcRenderer.invoke("provider:send-message", { sessionId, message }),
  cancelProvider: () => ipcRenderer.invoke("provider:cancel"),
  getProviderModels: (providerId: string) =>
    ipcRenderer.invoke("provider:models", { providerId }),
  setModel: (providerId: string, modelId: string) =>
    ipcRenderer.invoke("provider:set-model", { providerId, modelId }),
  pingProvider: (providerId: string) =>
    ipcRenderer.invoke("provider:ping", { providerId }),
  getProviderHealth: () => ipcRenderer.invoke("provider:health"),

  // ── Settings ──
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (partial: any) => ipcRenderer.invoke("settings:update", partial),

  // ── Credentials ──
  isKeychainAvailable: () => ipcRenderer.invoke("credentials:is-keychain-available"),
  getCredentialStatus: (providerId: string) =>
    ipcRenderer.invoke("credentials:status", { providerId }),
  setCredential: (providerId: string, key: string) =>
    ipcRenderer.invoke("credentials:set", { providerId, key }),
  deleteCredential: (providerId: string) =>
    ipcRenderer.invoke("credentials:delete", { providerId }),
  getMaskedCredential: (providerId: string) =>
    ipcRenderer.invoke("credentials:get-masked", { providerId }),

  // ── Voice ──
  speakText: (text: string) => ipcRenderer.invoke("voice:speak", { text }),
  stopSpeaking: () => ipcRenderer.invoke("voice:stop-speaking"),
  isSpeaking: () => ipcRenderer.invoke("voice:is-speaking"),
  transcribeAudio: (audioBase64: string) =>
    ipcRenderer.invoke("voice:transcribe", { audioBase64 }),

  // ── System / Security ──
  openSystemSettings: (pane: string) =>
    ipcRenderer.invoke("system:open-settings", { pane }),
  redactText: (text: string, patterns: string[]) =>
    ipcRenderer.invoke("security:redact", { text, patterns }),

  // ── Window ──
  setWindowPosition: (x: number, y: number) =>
    ipcRenderer.invoke("window:set-position", { x, y }),
  toggleMini: () => ipcRenderer.invoke("window:toggle-mini"),
  getScreenSize: () => ipcRenderer.invoke("window:get-screen-size"),
  getWindowPosition: () => ipcRenderer.invoke("window:get-position"),
  focusMainPanel: () => ipcRenderer.invoke("window:focus-main"),
  saveWindowState: () => ipcRenderer.invoke("window:save-state"),
  ensureVisible: () => ipcRenderer.invoke("window:ensure-visible"),
  getWindowVisibility: () => ipcRenderer.invoke("window:get-visibility"),
  closeWindow: () => ipcRenderer.invoke("window:close"),
  minimizeWindow: () => ipcRenderer.invoke("window:minimize"),
  toggleMaximize: () => ipcRenderer.invoke("window:toggle-maximize"),
  startDrag: () => ipcRenderer.invoke("window:start-drag"),
  hideWindow: () => ipcRenderer.invoke("window:hide"),
  setWindowSize: (width: number, height: number) =>
    ipcRenderer.invoke("window:set-size", { width, height }),

  // ── Agent ──
  approveTool: () => ipcRenderer.invoke("agent:approve"),
  denyTool: () => ipcRenderer.invoke("agent:deny"),

  // ── Accessibility ──
  getFrontmostPid: () => ipcRenderer.invoke("accessibility:frontmost-pid"),
  getSelectionBoundsCmd: (pid: number) =>
    ipcRenderer.invoke("accessibility:selection-bounds", { pid }),
  getSelectedTextCmd: (pid: number) =>
    ipcRenderer.invoke("accessibility:selected-text", { pid }),
  replaceSelectedTextCmd: (pid: number, text: string) =>
    ipcRenderer.invoke("accessibility:replace-text", { pid, text }),
  checkAccessibilityTrusted: () => ipcRenderer.invoke("accessibility:check-trusted"),
  startAccessibilityMonitoring: () =>
    ipcRenderer.invoke("accessibility:start-monitoring"),
  stopAccessibilityMonitoring: () =>
    ipcRenderer.invoke("accessibility:stop-monitoring"),

  // ── Suggestion ──
  handleTextSelection: (data?: any) => ipcRenderer.invoke("suggestion:handle-selection", data),
  triggerSelectionViaClipboard: () =>
    ipcRenderer.invoke("suggestion:trigger-clipboard"),
  getSuggestionData: () => ipcRenderer.invoke("suggestion:get-data"),
  executeSuggestion: (args: {
    pid: number;
    promptTemplate: string;
    selectedText: string;
    isEditAction: boolean;
  }) => ipcRenderer.invoke("suggestion:execute", args),

  // ── Events (subscribe/unsubscribe) ──
  on: (channel: string, callback: (...args: any[]) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, ...args: any[]) =>
      callback(...args);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
  },
  once: (channel: string, callback: (...args: any[]) => void) => {
    ipcRenderer.once(channel, (_event, ...args) => callback(...args));
  },
  removeAllListeners: (channel: string) =>
    ipcRenderer.removeAllListeners(channel),
};

contextBridge.exposeInMainWorld("electronAPI", electronAPI);
