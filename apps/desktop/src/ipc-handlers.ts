import { app, BrowserWindow, ipcMain, screen, shell } from "electron";
import { statSync, readFileSync, existsSync, writeFileSync, readdirSync, unlinkSync, mkdirSync } from "fs";
import { join, resolve } from "path";
import { homedir } from "os";
import { IPC, EVENTS } from "@pointer/shared";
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
} from "@pointer/backend";
import type { AccessibilityProvider } from "@pointer/backend";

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

export function setupIpcHandlers(winCtl: WindowControls) {
  const storage = new StorageLayout();

  // ── ensure dirs on first handler call ──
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
    const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const session = {
      id,
      provider: "opencode",
      model: "",
      context,
      messages: prompt ? [{ role: "user", content: prompt, timestamp: Date.now() }] : [],
      status: "idle",
      createdAt: Date.now(),
    };
    writeFileSync(storage.sessionFile(id), JSON.stringify(session, null, 2), "utf-8");

    const index = storage.readSessionIndex();
    index.unshift({ id, provider: "opencode", model: "", createdAt: Date.now(), messageCount: session.messages.length, preview: prompt?.slice(0, 80) ?? "" });
    storage.writeSessionIndex(index.slice(0, 100));
    return { id };
  });

  ipcMain.handle("session:replay-last", async () => {
    const index = storage.readSessionIndex();
    if (index.length === 0) return null;
    const latest = index[0];
    const data = storage.readSessionFile(latest.id);
    return data ?? null;
  });

  ipcMain.handle("session:list", async (_e, { limit }: { limit?: number }) => {
    const index = storage.readSessionIndex();
    return index.slice(0, limit ?? 50);
  });

  ipcMain.handle("session:clear-history", async (_e, { scope }: { scope: string }) => {
    if (scope === "all") {
      for (const f of storage.listSessionFiles()) {
        try { unlinkSync(join(storage.sessionsDir(), f)); } catch { /* ignore */ }
      }
      writeFileSync(storage.sessionIndexFile(), "[]", "utf-8");
    }
    return true;
  });

  ipcMain.handle("session:export-html", async (_e, { sessionId }: { sessionId: string }) => {
    const data = storage.readSessionFile(sessionId);
    if (!data) return null;
    const msgs = (data as any).messages ?? [];
    const html = `<html><body style="background:#1a1a2e;color:#e0e0e0;font-family:sans-serif;padding:20px">
      <h1>Session ${sessionId}</h1>
      ${msgs.map((m: any) => `<div style="margin:8px 0"><strong>${m.role}:</strong> ${m.content}</div>`).join("\n")}
    </body></html>`;
    return html;
  });

  ipcMain.handle("session:truncate", async (_e, { sessionId, maxTokens }: { sessionId: string; maxTokens: number }) => {
    const data = storage.readSessionFile(sessionId);
    if (!data) return null;
    const msgs = (data as any).messages ?? [];
    let totalChars = 0;
    const truncated = [];
    for (const m of msgs) {
      totalChars += (m.content ?? "").length;
      if (totalChars > maxTokens * 4) break;
      truncated.push(m);
    }
    (data as any).messages = truncated;
    writeFileSync(storage.sessionFile(sessionId), JSON.stringify(data, null, 2), "utf-8");
    return data;
  });

  // ── Context ──
  ipcMain.handle("context:capture", async () => {
    throw new Error("Not implemented in Phase 1");
  });
  ipcMain.handle("context:capture-region", async (_e, _args: { sound?: boolean }) => {
    throw new Error("Not implemented in Phase 1");
  });
  ipcMain.handle("context:capture-region-centered", async (_e, _args: { width?: number; height?: number }) => {
    throw new Error("Not implemented in Phase 1");
  });
  ipcMain.handle("context:get-cursor-position", async () => {
    const cursor = screen.getCursorScreenPoint();
    return { x: cursor.x, y: cursor.y };
  });

  // ── Provider ──
  ipcMain.handle("provider:status", async () => {
    return [
      { id: "anthropic", label: "Anthropic", kind: "httpApi", available: true, credentialStatus: "none", supportsAgent: false },
      { id: "openai", label: "OpenAI", kind: "httpApi", available: true, credentialStatus: "none", supportsAgent: false },
      { id: "google", label: "Google", kind: "httpApi", available: true, credentialStatus: "none", supportsAgent: false },
    ];
  });
  ipcMain.handle("provider:set", async (_e, { providerId }: { providerId: string }) => {
    const s = saveSettings({ provider: providerId });
    return s;
  });
  ipcMain.handle("provider:send-message", async (_e, _args: { sessionId: string; message: string }) => {
    throw new Error("Not implemented in Phase 2");
  });
  ipcMain.handle("provider:cancel", async () => {
    // noop in Phase 1
  });
  ipcMain.handle("provider:models", async () => {
    return [];
  });
  ipcMain.handle("provider:set-model", async (_e, _args: { providerId: string; modelId: string }) => {
    // noop in Phase 2
  });
  ipcMain.handle("provider:ping", async () => {
    return true;
  });
  ipcMain.handle("provider:health", async () => {
    return { healthy: true, providers: {} };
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

  // ── Window Controls (renderer-facing) ──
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

  ipcMain.handle("window:start-drag", async (e) => {
    const win = BrowserWindow.getAllWindows()[0];
    win?.webContents.send(EVENTS.WINDOW_STATE_CHANGED, { dragging: true });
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
