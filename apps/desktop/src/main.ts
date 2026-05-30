import { app, BrowserWindow, globalShortcut, screen, session } from "electron";
import { join } from "path";
import { execSync } from "child_process";
import { autoUpdater } from "electron-updater";
import { setupIpcHandlers } from "./ipc-handlers.js";
import { EVENTS } from "@pointer/shared";

const isDev = !app.isPackaged && process.env.NODE_ENV !== "production";

let mainWindow: BrowserWindow | null = null;
let miniWindow: BrowserWindow | null = null;
let isMini = false;
let isQuitting = false;

function getPreloadPath(): string {
  return join(__dirname, "..", "dist", "preload.js");
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 440,
    height: 600,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    minWidth: 320,
    minHeight: 400,
    hasShadow: false,
    show: true,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  win.on("enter-full-screen", () => {
    win.webContents.send(EVENTS.WINDOW_STATE_CHANGED, { maximized: true });
  });

  win.on("leave-full-screen", () => {
    win.webContents.send(EVENTS.WINDOW_STATE_CHANGED, { maximized: false });
  });

  return win;
}

function createMiniWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 180,
    height: 48,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    show: true,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  return win;
}

function loadContent(win: BrowserWindow) {
  if (isDev) {
    win.loadURL("http://localhost:1420");
  } else {
    const distPath = join(__dirname, "renderer", "index.html");
    win.loadFile(distPath);
  }
}

function toggleMini() {
  if (isMini) {
    miniWindow?.close();
    miniWindow = null;
    mainWindow = createMainWindow();
    loadContent(mainWindow);
    isMini = false;
  } else {
    if (mainWindow) {
      const [cx, cy] = mainWindow.getPosition();
      mainWindow.close();
      mainWindow = null;
      miniWindow = createMiniWindow();
      miniWindow.setPosition(cx + 130, cy + 276);
      loadContent(miniWindow);
      isMini = true;
    }
  }
  const target = isMini ? miniWindow : mainWindow;
  target?.webContents.send(EVENTS.WINDOW_STATE_CHANGED, { isMini });
}

function setWindowPosition(x: number, y: number) {
  const target = isMini ? miniWindow : mainWindow;
  target?.setPosition(Math.round(x), Math.round(y));
}

function focusMainPanel() {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  } else if (miniWindow) {
    if (miniWindow.isMinimized()) miniWindow.restore();
    miniWindow.show();
    miniWindow.focus();
  }
}

function ensureVisible() {
  const target = isMini ? miniWindow : mainWindow;
  if (!target) return;
  const cursor = screen.getCursorScreenPoint();
  const displays = screen.getAllDisplays();
  for (const display of displays) {
    const { x, y, width, height } = display.workArea;
    if (cursor.x >= x && cursor.x <= x + width && cursor.y >= y && cursor.y <= y + height) {
      const w = target.getBounds();
      const wx = Math.max(x, Math.min(w.x, x + width - w.width));
      const wy = Math.max(y, Math.min(w.y, y + height - w.height));
      target.setPosition(wx, wy);
      return;
    }
  }
}

autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

autoUpdater.on("error", (err) => {
  console.error("[auto-updater]", err.message);
});

autoUpdater.on("checking-for-update", () => {
  console.log("[auto-updater] checking for update");
});

autoUpdater.on("update-available", (info) => {
  console.log("[auto-updater] update available:", info.version);
  const win = BrowserWindow.getAllWindows()[0];
  win?.webContents.send(EVENTS.UPDATE_AVAILABLE, { version: info.version, releaseDate: info.releaseDate });
});

autoUpdater.on("update-not-available", () => {
  console.log("[auto-updater] no update available");
});

autoUpdater.on("download-progress", (progress) => {
  const win = BrowserWindow.getAllWindows()[0];
  win?.webContents.send(EVENTS.UPDATE_DOWNLOAD_PROGRESS, {
    percent: progress.percent,
    bytesPerSecond: progress.bytesPerSecond,
    total: progress.total,
    transferred: progress.transferred,
  });
});

autoUpdater.on("update-downloaded", (info) => {
  console.log("[auto-updater] update downloaded:", info.version);
  const win = BrowserWindow.getAllWindows()[0];
  win?.webContents.send(EVENTS.UPDATE_DOWNLOADED, { version: info.version });
});

app.on("ready", () => {
  setupIpcHandlers({ toggleMini, setWindowPosition, focusMainPanel, ensureVisible, isMini: () => isMini });

  mainWindow = createMainWindow();
  loadContent(mainWindow);

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: "detach" });
  }

  globalShortcut.register("Alt+Space", () => {
    const isTrusted = checkAccessibilityTrusted();
    if (!isTrusted) {
      focusMainPanel();
      mainWindow?.webContents.send(EVENTS.HOTKEY_TRIGGERED);
      return;
    }
    // Accessibility trusted: auto-copy selected text from frontmost app
    try {
      execSync(`osascript -e 'tell application "System Events" to keystroke "c" using command down' && sleep 0.1`, { timeout: 3000 });
    } catch { /* no selection or permission issue */ }
    focusMainPanel();
    mainWindow?.webContents.send(EVENTS.HOTKEY_TRIGGERED);
  });

  // Option+R: capture screen region centered on cursor
  globalShortcut.register("Alt+R", () => {
    focusMainPanel();
    mainWindow?.webContents.send(EVENTS.REGION_CAPTURE);
  });

function checkAccessibilityTrusted(): boolean {
  if (process.platform !== "darwin") return true;
  try {
    const out = execSync(
      `osascript -e 'tell application "System Events" to get UI elements enabled'`,
      { timeout: 500, stdio: "pipe", encoding: "utf8" }
    );
    return out.trim() === "true";
  } catch {
    return false;
  }
}

  if (!isDev) {
    autoUpdater.checkForUpdatesAndNotify();
  }

  if (process.platform === "darwin") {
    app.dock?.hide();
  }

  const csp = isDev
    ? "default-src 'self'; script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: data: blob:; connect-src 'self' ipc: ws: http://localhost:* https://*.openai.com https://api.anthropic.com https://generativelanguage.googleapis.com https://openrouter.ai https://api.github.com https://github.com https://objects.githubusercontent.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'"
    : "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: data: blob:; connect-src 'self' ipc: http://localhost:* https://*.openai.com https://api.anthropic.com https://generativelanguage.googleapis.com https://openrouter.ai https://api.github.com https://github.com https://objects.githubusercontent.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'";

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [csp],
      },
    });
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (!mainWindow && !miniWindow) {
    mainWindow = createMainWindow();
    loadContent(mainWindow);
  } else {
    focusMainPanel();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
});
