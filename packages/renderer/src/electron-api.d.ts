export interface ElectronAPI {
  initializeApp(): Promise<{
    version: string;
    providers: string[];
    defaultProvider: string;
    settings: Record<string, unknown>;
  }>;
  getDiagnostics(): Promise<{
    platform: string;
    arch: string;
    electronVersion: string;
    nodeVersion: string;
    chromeVersion: string;
  }>;

  // FS
  checkMtime(path: string): Promise<number>;
  readFile(path: string): Promise<string>;
  getHomeDir(): Promise<string>;

  // Session
  startSession(context: any, prompt?: string): Promise<{ id: string }>;
  replayLastSession(): Promise<any>;
  listSessions(limit?: number): Promise<any[]>;
  clearHistory(scope: string): Promise<boolean>;
  exportSessionHtml(sessionId: string): Promise<string | null>;
  truncateSession(sessionId: string, maxTokens: number): Promise<any>;

  // Context
  captureContext(mode: string): Promise<any>;
  captureRegion(sound?: boolean): Promise<any>;
  captureRegionCentered(width?: number, height?: number): Promise<any>;
  getCursorPosition(): Promise<{ x: number; y: number }>;

  // Provider
  getProviderStatus(): Promise<any[]>;
  setProvider(providerId: string): Promise<any>;
  sendMessage(sessionId: string, message: string): Promise<any>;
  cancelProvider(): Promise<void>;
  getProviderModels(providerId: string): Promise<any[]>;
  setModel(providerId: string, modelId: string): Promise<void>;
  pingProvider(providerId: string): Promise<boolean>;
  getProviderHealth(): Promise<{ healthy: boolean; providers: Record<string, any> }>;

  // Settings
  getSettings(): Promise<any>;
  updateSettings(partial: any): Promise<any>;

  // Credentials
  isKeychainAvailable(): Promise<boolean>;
  getCredentialStatus(providerId: string): Promise<string>;
  setCredential(providerId: string, key: string): Promise<boolean>;
  deleteCredential(providerId: string): Promise<boolean>;
  getMaskedCredential(providerId: string): Promise<string | null>;

  // Voice
  speakText(text: string): Promise<void>;
  stopSpeaking(): Promise<void>;
  isSpeaking(): Promise<boolean>;
  transcribeAudio(audioBase64: string): Promise<string>;

  // System / Security
  openSystemSettings(pane: string): Promise<void>;
  redactText(text: string, patterns: string[]): Promise<string>;

  // Window
  setWindowPosition(x: number, y: number): Promise<void>;
  toggleMini(): Promise<void>;
  getScreenSize(): Promise<{ width: number; height: number }>;
  getWindowPosition(): Promise<{ x: number; y: number }>;
  focusMainPanel(): Promise<void>;
  saveWindowState(): Promise<void>;
  ensureVisible(): Promise<void>;
  getWindowVisibility(): Promise<boolean>;
  closeWindow(): Promise<void>;
  minimizeWindow(): Promise<void>;
  toggleMaximize(): Promise<void>;
  startDrag(): Promise<void>;
  hideWindow(): Promise<void>;
  setWindowSize(width: number, height: number): Promise<void>;

  // Agent
  approveTool(): Promise<void>;
  denyTool(): Promise<void>;

  // Accessibility
  getFrontmostPid(): Promise<number>;
  getSelectedTextCmd(pid: number): Promise<string>;
  getSelectionBoundsCmd(pid: number): Promise<{ x: number; y: number; width: number; height: number }>;
  replaceSelectedTextCmd(pid: number, text: string): Promise<void>;
  checkAccessibilityTrusted(): Promise<boolean>;
  startAccessibilityMonitoring(): Promise<void>;
  stopAccessibilityMonitoring(): Promise<void>;

  // Suggestion
  handleTextSelection(data?: any): Promise<any>;
  triggerSelectionViaClipboard(): Promise<any>;
  getSuggestionData(): Promise<any>;
  executeSuggestion(args: { pid: number; promptTemplate: string; selectedText: string; isEditAction: boolean }): Promise<void>;

  // Events
  on(channel: string, callback: (...args: any[]) => void): () => void;
  once(channel: string, callback: (...args: any[]) => void): void;
  removeAllListeners(channel: string): void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
