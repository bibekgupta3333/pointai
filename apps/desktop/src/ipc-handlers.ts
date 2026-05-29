import { app, BrowserWindow, ipcMain, screen, shell } from "electron";
import { statSync, readFileSync, existsSync, writeFileSync, readdirSync, unlinkSync, mkdirSync } from "fs";
import { join, resolve } from "path";
import { homedir } from "os";
import { IPC, EVENTS } from "@pointer/shared";
import type { ChunkPayload, DonePayload, ErrorPayload, StartPayload } from "@pointer/shared";
import {
  StorageLayout,
  AppSettings,
  loadSettings,
  saveSettings,
  isPointerOwnedPath,
  redactSensitive,
  createAccessibilityProvider,
  isKeychainAvailable,
  credentialStatus,
  credentialSet,
  credentialDelete,
  credentialGetMasked,
  generateId,
  nowSecs,
  saveSession,
  loadSession,
  loadLastSession,
  listSessions,
  clearHistory as clearSessionHistory,
  truncateSession as truncateSessionFn,
  detectProvidersAsync,
  getAdapter,
  resolveModel,
  cancelCurrentProvider,
  setActiveProvider,
  clearActiveProvider,
  resolveProviderChain,
  resolveAvailableProvider,
  isAuthAppError,
  probeProviderHealth,
  pingProvider,
  runCliProvider,
  runApiProvider,
  captureContext as captureCtx,
  captureRegion as captureRegionCtx,
  captureRegionCentered as captureRegionCenteredCtx,
  getCursorPosition as getCursorPositionCtx,
  buildTextPrompt,
  buildRegionPrompt,
} from "@pointer/backend";
import {
  AccessibilityState,
  getMouseMonitor,
  getSuggestionState,
  getTtsPlayer,
  transcribeAudio,
  getApprovalState,
  WindowManager,
} from "@pointer/backend";
import type { AccessibilityProvider, Session, CapturedContext } from "@pointer/backend";

export interface WindowControls {
  toggleMini: () => void;
  setWindowPosition: (x: number, y: number) => void;
  focusMainPanel: () => void;
  ensureVisible: () => void;
  isMini: () => boolean;
}

let accessibilityProvider: AccessibilityProvider | null = null;
let accessibilityState: AccessibilityState | null = null;
const ttsPlayer = getTtsPlayer();

function getAccessibility(): AccessibilityProvider {
  if (!accessibilityProvider) {
    accessibilityProvider = createAccessibilityProvider();
  }
  return accessibilityProvider;
}

function getAccessibilityState(): AccessibilityState {
  if (!accessibilityState) {
    accessibilityState = new AccessibilityState();
  }
  return accessibilityState;
}

function getMainWindow(): BrowserWindow | null {
  return BrowserWindow.getAllWindows()[0] ?? null;
}

function emit(channel: string, payload: unknown): void {
  const win = getMainWindow();
  if (win) {
    win.webContents.send(channel, payload);
  }
}

export function setupIpcHandlers(winCtl: WindowControls) {
  const storage = new StorageLayout();

  storage.ensureDirs();

  // ── App ──
  ipcMain.handle("app:initialize", async () => {
    const settings = loadSettings();
    return {
      version: app.getVersion(),
      providers: ["anthropic", "openai", "google"],
      defaultProvider: settings.provider,
      settings,
    };
  });

  ipcMain.handle("app:diagnostics", async () => {
    return {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      chromeVersion: process.versions.chrome,
    };
  });

  // ── FS ──
  ipcMain.handle("fs:check-mtime", async (_e, path: string) => {
    if (!isPointerOwnedPath(path)) return 0;
    try {
      const stat = statSync(path);
      return stat.mtimeMs;
    } catch {
      return 0;
    }
  });

  ipcMain.handle("fs:read-file", async (_e, path: string) => {
    if (!isPointerOwnedPath(path)) {
      throw new Error("Access denied: path outside ~/.pointer");
    }
    return readFileSync(path, "utf-8");
  });

  ipcMain.handle("fs:get-home-dir", async () => homedir());

  // ── Security ──
  ipcMain.handle("security:redact", async (_e, { text, patterns }: { text: string; patterns: string[] }) => {
    return redactSensitive(text, patterns);
  });

  // ── Session ──
  ipcMain.handle("session:start", async (_e, { context, prompt }: { context: any; prompt?: string }) => {
    const id = generateId();
    const session: Session = {
      id,
      mode: "text",
      provider: "opencode",
      status: "active",
      context: {
        mode: "text",
        activeApp: context?.activeApp ?? "unknown",
        bundleId: context?.bundleId ?? "unknown",
        cursorX: context?.cursorX ?? 0,
        cursorY: context?.cursorY ?? 0,
        selectedText: context?.selectedText ?? "",
        regionPath: context?.regionPath ?? null,
        source: "selection",
        capturedAt: nowSecs(),
      },
      messages: prompt ? [{ role: "user", content: prompt, timestamp: nowSecs() }] : [],
      createdAt: nowSecs(),
      updatedAt: nowSecs(),
    };
    saveSession(storage, session);
    return { id };
  });

  ipcMain.handle("session:replay-last", async () => {
    try {
      const session = loadLastSession(storage);
      return session;
    } catch {
      return null;
    }
  });

  ipcMain.handle("session:list", async (_e, { limit }: { limit?: number }) => {
    return listSessions(storage, limit ?? 50);
  });

  ipcMain.handle("session:clear-history", async (_e, { scope }: { scope: string }) => {
    clearSessionHistory(storage, scope);
    return true;
  });

  ipcMain.handle("session:export-html", async (_e, { sessionId }: { sessionId: string }) => {
    try {
      const data = loadSession(storage, sessionId);
      const msgs = data.messages ?? [];
      const html = `<html><body style="background:#1a1a2e;color:#e0e0e0;font-family:sans-serif;padding:20px">
        <h1>Session ${sessionId}</h1>
        ${msgs.map((m: any) => `<div style="margin:8px 0"><strong>${m.role}:</strong> ${m.content}</div>`).join("\n")}
      </body></html>`;
      return html;
    } catch {
      return null;
    }
  });

  ipcMain.handle("session:truncate", async (_e, { sessionId, maxTokens }: { sessionId: string; maxTokens: number }) => {
    try {
      const data = loadSession(storage, sessionId);
      const truncated = truncateSessionFn(data, { maxTokens: maxTokens ?? 4096 });
      saveSession(storage, truncated);
      return truncated;
    } catch {
      return null;
    }
  });

  // ── Context ──
  ipcMain.handle("context:capture", async (_e, { mode }: { mode?: string }) => {
    const captureMode = (mode as any) ?? "text";
    const ctx = captureCtx(captureMode);
    return ctx;
  });

  ipcMain.handle("context:capture-region", async (_e, { sound }: { sound?: boolean }) => {
    const path = captureRegionCtx(sound ?? false);
    return { path };
  });

  ipcMain.handle("context:capture-region-centered", async (_e, { width, height }: { width?: number; height?: number }) => {
    const path = captureRegionCenteredCtx(width, height);
    return { path };
  });

  ipcMain.handle("context:get-cursor-position", async () => {
    return getCursorPositionCtx();
  });

  // ── Provider ──
  ipcMain.handle("provider:status", async () => {
    return detectProvidersAsync();
  });

  ipcMain.handle("provider:set", async (_e, { providerId }: { providerId: string }) => {
    const s = saveSettings({ provider: providerId });
    return s;
  });

  ipcMain.handle("provider:send-message", async (_e, { sessionId, message }: { sessionId: string; message: string }) => {
    const settings = loadSettings();
    const primaryProvider = settings.provider || "claude";
    const chain = resolveProviderChain(primaryProvider);
    const resolved = await resolveAvailableProvider(chain);

    if (!resolved) {
      const errPayload: ErrorPayload = {
        sessionId,
        error: "NO_AVAILABLE_PROVIDER",
        message: "No provider is available — check your credentials",
      };
      emit(EVENTS.PROVIDER_ERROR, errPayload);
      return null;
    }

    const { providerId, apiKey } = resolved;
    const adapter = getAdapter(providerId);
    if (!adapter) {
      const errPayload: ErrorPayload = {
        sessionId,
        error: "UNSUPPORTED_PROVIDER",
        message: `Provider ${providerId} not found`,
      };
      emit(EVENTS.PROVIDER_ERROR, errPayload);
      return null;
    }

    const settings2 = loadSettings();
    const model = resolveModel(providerId, (settings2 as any).providerModels ?? {});

    const controller = new AbortController();
    setActiveProvider(sessionId, controller);

    const startPayload: StartPayload = { sessionId, provider: providerId };
    emit(EVENTS.PROVIDER_START, startPayload);

    const startTime = Date.now();

    try {
      let fullText = "";

      if (adapter.kind === "cli" && adapter.buildCommand) {
        const generator = runCliProvider(providerId, message, undefined, controller.signal);
        for await (const chunk of generator) {
          fullText += chunk;
          const chunkPayload: ChunkPayload = { sessionId, chunk };
          emit(EVENTS.PROVIDER_CHUNK, chunkPayload);
        }
      } else if (adapter.kind === "httpApi" && adapter.buildChatRequest) {
        const request = adapter.buildChatRequest(message, model, apiKey);
        const generator = runApiProvider(request, undefined, controller.signal);
        for await (const chunk of generator) {
          fullText += chunk;
          const chunkPayload: ChunkPayload = { sessionId, chunk };
          emit(EVENTS.PROVIDER_CHUNK, chunkPayload);
        }
      } else {
        throw new Error(`Provider ${providerId} has no build method`);
      }

      const elapsedSecs = (Date.now() - startTime) / 1000;

      const donePayload: DonePayload = {
        sessionId,
        fullText,
        elapsedSecs,
      };
      emit(EVENTS.PROVIDER_DONE, donePayload);

      try {
        const session = loadSession(storage, sessionId);
        session.messages.push({ role: "user", content: message, timestamp: nowSecs() });
        session.messages.push({ role: "assistant", content: fullText, timestamp: nowSecs() });
        session.updatedAt = nowSecs();
        session.status = "complete";
        saveSession(storage, session);
        emit(EVENTS.SESSION_UPDATED, { sessionId });
      } catch { /* session save is best-effort */ }

      return fullText;
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const errorCode = err instanceof Error && "code" in err ? (err as any).code : "UNKNOWN_ERROR";
      const errPayload: ErrorPayload = {
        sessionId,
        error: errorCode,
        message: errorMessage,
      };
      emit(EVENTS.PROVIDER_ERROR, errPayload);

      try {
        const session = loadSession(storage, sessionId);
        session.status = "failed";
        session.updatedAt = nowSecs();
        saveSession(storage, session);
      } catch { /* ignore */ }

      return null;
    } finally {
      clearActiveProvider();
    }
  });

  ipcMain.handle("provider:cancel", async () => {
    cancelCurrentProvider();
  });

  ipcMain.handle("provider:models", async (_e, { providerId }: { providerId: string }) => {
    const adapter = getAdapter(providerId);
    return adapter ? adapter.availableModels : [];
  });

  ipcMain.handle("provider:set-model", async (_e, { providerId, modelId }: { providerId: string; modelId: string }) => {
    const settings = loadSettings();
    const providerModels = (settings as any).providerModels ?? {};
    providerModels[providerId] = modelId;
    saveSettings({ ...(settings as any), providerModels } as any);
  });

  ipcMain.handle("provider:ping", async (_e, { providerId }: { providerId: string }) => {
    return pingProvider(providerId);
  });

  ipcMain.handle("provider:health", async () => {
    const providers = ["opencode", "codex", "chatgpt", "claude", "gemini", "openrouter"];
    const results: Record<string, any> = {};
    for (const pid of providers) {
      results[pid] = await probeProviderHealth(pid);
    }
    const healthy = Object.values(results).some((r: any) => r.healthy);
    return { healthy, providers: results };
  });

  // ── Settings ──
  ipcMain.handle("settings:get", async () => loadSettings());

  ipcMain.handle("settings:update", async (_e, partial: Partial<AppSettings>) => {
    const before = loadSettings();
    const after = saveSettings(partial);
    if (before.theme !== after.theme) {
      BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(EVENTS.SETTINGS_CHANGED, { theme: after.theme }));
    }
    return after;
  });

  // ── Credentials ──
  ipcMain.handle("credentials:is-keychain-available", async () => {
    return isKeychainAvailable();
  });

  ipcMain.handle("credentials:status", async (_e, { providerId }: { providerId: string }) => {
    return credentialStatus(providerId);
  });

  ipcMain.handle("credentials:set", async (_e, { providerId, key }: { providerId: string; key: string }) => {
    return credentialSet(providerId, key);
  });

  ipcMain.handle("credentials:delete", async (_e, { providerId }: { providerId: string }) => {
    return credentialDelete(providerId);
  });

  ipcMain.handle("credentials:get-masked", async (_e, { providerId }: { providerId: string }) => {
    return credentialGetMasked(providerId);
  });

  // ── Voice ──
  ipcMain.handle("voice:speak", async (_e, { text }: { text: string }) => {
    await ttsPlayer.speak(text);
  });
  ipcMain.handle("voice:stop-speaking", async () => {
    ttsPlayer.stop();
  });
  ipcMain.handle("voice:is-speaking", async () => {
    return ttsPlayer.isSpeaking();
  });
  ipcMain.handle("voice:transcribe", async (_e, { audioBase64 }: { audioBase64: string }) => {
    return transcribeAudio(audioBase64);
  });

  // ── System ──
  ipcMain.handle("system:open-settings", async (_e, { pane }: { pane: string }) => {
    if (process.platform === "darwin") {
      const panes: Record<string, string> = {
        accessibility: "Privacy_Accessibility",
        "input-monitoring": "Privacy_InputMonitoring",
        security: "",
      };
      const subpane = panes[pane] || "";
      const url = subpane
        ? `x-apple.systempreferences:com.apple.preference.security?${subpane}`
        : "x-apple.systempreferences:com.apple.preference.security";
      shell.openExternal(url);
    } else {
      shell.openExternal("https://support.apple.com/guide/mac-help/");
    }
  });

  // ── Window ──
  ipcMain.handle("window:set-position", async (_e, { x, y }: { x: number; y: number }) => {
    winCtl.setWindowPosition(x, y);
  });

  ipcMain.handle("window:toggle-mini", async () => {
    winCtl.toggleMini();
  });

  ipcMain.handle("window:get-screen-size", async () => {
    const display = screen.getPrimaryDisplay();
    return { width: display.workAreaSize.width, height: display.workAreaSize.height };
  });

  ipcMain.handle("window:get-position", async () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return { x: 0, y: 0 };
    const [x, y] = win.getPosition();
    return { x, y };
  });

  ipcMain.handle("window:focus-main", async () => {
    winCtl.focusMainPanel();
  });

  ipcMain.handle("window:save-state", async () => {
    // Phase 2: persist window bounds
  });

  ipcMain.handle("window:ensure-visible", async () => {
    winCtl.ensureVisible();
  });

  ipcMain.handle("window:get-visibility", async () => {
    const win = BrowserWindow.getAllWindows()[0];
    return win?.isVisible() ?? false;
  });

  ipcMain.handle("window:close", async () => {
    const win = BrowserWindow.getAllWindows()[0];
    win?.close();
  });

  ipcMain.handle("window:minimize", async () => {
    const win = BrowserWindow.getAllWindows()[0];
    win?.minimize();
  });

  ipcMain.handle("window:toggle-maximize", async () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return;
    if (win.isFullScreen()) {
      win.setFullScreen(false);
    } else {
      win.setFullScreen(true);
    }
  });

  ipcMain.handle("window:start-drag", async () => {
    emit(EVENTS.WINDOW_STATE_CHANGED, { dragging: true });
  });

  ipcMain.handle("window:hide", async () => {
    const win = BrowserWindow.getAllWindows()[0];
    win?.hide();
  });

  ipcMain.handle("window:set-size", async (_e, { width, height }: { width: number; height: number }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      win.setSize(Math.round(width), Math.round(height));
    }
  });

  // ── Agent ──
  ipcMain.handle("agent:approve", async () => {
    getApprovalState().respond(true);
  });
  ipcMain.handle("agent:deny", async () => {
    getApprovalState().respond(false);
  });

  // ── Accessibility ──
  ipcMain.handle("accessibility:frontmost-pid", async () => {
    const ax = getAccessibility();
    return ax.getFrontmostPid();
  });

  ipcMain.handle("accessibility:selected-text", async (_e, { pid }: { pid: number }) => {
    const ax = getAccessibility();
    return ax.getSelectedText(pid);
  });

  ipcMain.handle("accessibility:selection-bounds", async (_e, { pid }: { pid: number }) => {
    const ax = getAccessibility();
    return ax.getSelectionBounds(pid);
  });

  ipcMain.handle("accessibility:replace-text", async (_e, { pid, text }: { pid: number; text: string }) => {
    const ax = getAccessibility();
    await ax.replaceSelectedText(pid, text);
  });

  ipcMain.handle("accessibility:check-trusted", async () => {
    const ax = getAccessibility();
    return ax.checkTrusted();
  });

  ipcMain.handle("accessibility:is-secure-field", async (_e, { pid }: { pid: number }) => {
    const ax = getAccessibility();
    return ax.isSecureField(pid);
  });

  ipcMain.handle("accessibility:start-monitoring", async () => {
    const state = getAccessibilityState();
    await state.start((event: any) => {
      emit(EVENTS.SELECTION_DETECTED, event);
    });
  });

  ipcMain.handle("accessibility:stop-monitoring", async () => {
    const state = getAccessibilityState();
    state.stop();
  });

  // ── Suggestion ──
  const suggestionState = getSuggestionState();

  ipcMain.handle("suggestion:handle-selection", async (_e, data: any) => {
    const { pid, selectedText, appName, selectionBounds } = data || {};
    const screenSize = { width: 1920, height: 1080 };
    try {
      const s = screen.getPrimaryDisplay().workAreaSize;
      screenSize.width = s.width;
      screenSize.height = s.height;
    } catch { /* fallback */ }
    return suggestionState.handleTextSelection(
      { pid, selectedText: selectedText || "", appName: appName || "", selectionBounds: selectionBounds || { x: 0, y: 0, width: 0, height: 0 } },
      screenSize,
    );
  });

  ipcMain.handle("suggestion:trigger-clipboard", async () => {
    return suggestionState.triggerSelectionViaClipboard();
  });

  ipcMain.handle("suggestion:get-data", async () => {
    const data = suggestionState.getSuggestionData();
    if (!data) return null;
    return {
      suggestions: data.response.suggestions,
      selected_text: data.response.selectedText,
      popupX: data.response.popupX,
      popupY: data.response.popupY,
    };
  });

  ipcMain.handle("suggestion:execute", async (_e, args: { pid: number; promptTemplate: string; selectedText: string; isEditAction: boolean }) => {
    const { pid, promptTemplate, selectedText, isEditAction } = args;
    const prompt = promptTemplate.replace("{text}", selectedText);

    if (isEditAction) {
      const ax = getAccessibility();
      const { runApiProvider } = await import("@pointer/backend");
      const { getAdapter, resolveModel } = await import("@pointer/backend");
      const settings = loadSettings();
      const providerId = settings.provider || "claude";
      const { probeProviderHealth } = await import("@pointer/backend");
      const health = await probeProviderHealth(providerId);
      if (!health.healthy) throw new Error(`Provider ${providerId} is not healthy`);

      const { credentialGetMasked } = await import("@pointer/backend");
      const apiKey = await credentialGetMasked(providerId);
      const adapter = getAdapter(providerId);
      if (!adapter || adapter.kind !== "httpApi" || !adapter.buildChatRequest) {
        throw new Error(`Provider ${providerId} not available for text generation`);
      }

      const model = resolveModel(providerId, (loadSettings() as any).providerModels ?? {});
      const request = adapter.buildChatRequest(prompt, model, apiKey ?? "");
      let result = "";
      for await (const chunk of runApiProvider(request, undefined, new AbortController().signal)) {
        result += chunk;
      }
      await ax.replaceSelectedText(pid, result);
      return result;
    }

    const sessionId = generateId();
    const startPayload: StartPayload = { sessionId, provider: "suggestion" };
    emit(EVENTS.PROVIDER_START, startPayload);

    try {
      const settings = loadSettings();
      const providerId = settings.provider || "claude";
      const chain = resolveProviderChain(providerId);
      const resolved = await resolveAvailableProvider(chain);
      if (!resolved) throw new Error("No available provider");

      const { providerId: pid2, apiKey } = resolved;
      const adapter = getAdapter(pid2);
      if (!adapter) throw new Error(`Provider ${pid2} not found`);

      const model = resolveModel(pid2, (loadSettings() as any).providerModels ?? {});
      const controller = new AbortController();
      setActiveProvider(sessionId, controller);

      let fullText = "";
      if (adapter.kind === "httpApi" && adapter.buildChatRequest) {
        const request = adapter.buildChatRequest(prompt, model, apiKey ?? "");
        for await (const chunk of runApiProvider(request, undefined, controller.signal)) {
          fullText += chunk;
          emit(EVENTS.PROVIDER_CHUNK, { sessionId, chunk });
        }
      } else {
        throw new Error(`Cannot execute suggestion with provider ${pid2}`);
      }

      emit(EVENTS.PROVIDER_DONE, { sessionId, fullText, elapsedSecs: 0 });
      return fullText;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      emit(EVENTS.PROVIDER_ERROR, { sessionId, error: "SUGGESTION_FAILED", message: msg });
      return null;
    } finally {
      clearActiveProvider();
    }
  });
}
