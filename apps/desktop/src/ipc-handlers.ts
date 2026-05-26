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
import type { AccessibilityProvider, Session, CapturedContext } from "@pointer/backend";

export interface WindowControls {
  toggleMini: () => void;
  setWindowPosition: (x: number, y: number) => void;
  focusMainPanel: () => void;
  ensureVisible: () => void;
  isMini: () => boolean;
}

let accessibilityProvider: AccessibilityProvider | null = null;

function getAccessibility(): AccessibilityProvider {
  if (!accessibilityProvider) {
    accessibilityProvider = createAccessibilityProvider();
  }
  return accessibilityProvider;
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
      const msgs = data.messages ?? [];
      let totalChars = 0;
      const truncated = [];
      for (const m of msgs) {
        totalChars += (m.content ?? "").length;
        if (totalChars > maxTokens * 4) break;
        truncated.push(m);
      }
      data.messages = truncated;
      saveSession(storage, data);
      return data;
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
  ipcMain.handle("voice:speak", async () => { /* Phase 3 */ });
  ipcMain.handle("voice:stop-speaking", async () => { /* Phase 3 */ });
  ipcMain.handle("voice:is-speaking", async () => false);
  ipcMain.handle("voice:transcribe", async () => { throw new Error("Not implemented in Phase 1"); });

  // ── System ──
  ipcMain.handle("system:open-settings", async (_e, { pane }: { pane: string }) => {
    if (process.platform === "darwin") {
      shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${pane}`);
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
    if (win?.isMaximized()) win.unmaximize();
    else win?.maximize();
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
  ipcMain.handle("agent:approve", async () => { /* Phase 3 */ });
  ipcMain.handle("agent:deny", async () => { /* Phase 3 */ });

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
    const ax = getAccessibility();
    await ax.startMonitoring();
  });

  ipcMain.handle("accessibility:stop-monitoring", async () => {
    const ax = getAccessibility();
    await ax.stopMonitoring();
  });

  // ── Suggestion ──
  ipcMain.handle("suggestion:handle-selection", async () => {
    throw new Error("Not implemented in Phase 2");
  });
  ipcMain.handle("suggestion:trigger-clipboard", async () => {
    throw new Error("Not implemented in Phase 2");
  });
  ipcMain.handle("suggestion:get-data", async () => {
    return null;
  });
  ipcMain.handle("suggestion:execute", async () => {
    throw new Error("Not implemented in Phase 2");
  });
}
