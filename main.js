var __defProp = Object.defineProperty;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};

// ../../packages/backend/dist/paths.js
import { homedir } from "os";
import { resolve, normalize, relative } from "path";
function homeDir() {
  return homedir();
}
function pointerRoot() {
  return resolve(homedir(), ".pointer");
}
function isPointerOwnedPath(filePath) {
  const normalized = normalize(filePath);
  const root = normalize(pointerRoot());
  const rel = relative(root, normalized);
  return !rel.startsWith("..") && rel !== normalized;
}
var OS;
var init_paths = __esm({
  "../../packages/backend/dist/paths.js"() {
    "use strict";
    OS = {
      isMac: process.platform === "darwin",
      isWindows: process.platform === "win32",
      isLinux: process.platform === "linux"
    };
  }
});

// ../../packages/backend/dist/error.js
var AppError;
var init_error = __esm({
  "../../packages/backend/dist/error.js"() {
    "use strict";
    AppError = class extends Error {
      constructor(opts) {
        super(opts.message);
        this.name = "AppError";
        this.code = opts.code;
        this.recoverable = opts.recoverable ?? false;
        this.suggestedActions = opts.suggestedActions ?? [];
        this.debug = opts.debug;
      }
      toJSON() {
        return {
          code: this.code,
          message: this.message,
          recoverable: this.recoverable,
          suggestedActions: this.suggestedActions
        };
      }
    };
  }
});

// ../../packages/backend/dist/security.js
function isAllowedCommand(cmd) {
  const base = cmd.trim().split(/\s+/)[0];
  return ALLOWED_COMMANDS.has(base);
}
function redactSensitive(text, patterns) {
  let result = text;
  for (const pattern of patterns) {
    if (!pattern)
      continue;
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(escaped, "gi"), "***");
  }
  return result;
}
function redactContextText(text, patterns) {
  if (!patterns || patterns.length === 0)
    return text;
  return redactSensitive(text, patterns);
}
var ALLOWED_COMMANDS;
var init_security = __esm({
  "../../packages/backend/dist/security.js"() {
    "use strict";
    ALLOWED_COMMANDS = /* @__PURE__ */ new Set([
      "ls",
      "cat",
      "head",
      "tail",
      "echo",
      "pwd",
      "which",
      "date",
      "grep",
      "find",
      "wc",
      "sort",
      "uniq",
      "cut",
      "tr",
      "tee",
      "mkdir",
      "cp",
      "mv",
      "rm",
      "chmod",
      "touch",
      "git",
      "node",
      "npm",
      "npx",
      "pnpm",
      "deno",
      "bun",
      "python",
      "python3",
      "pip",
      "pip3",
      "curl",
      "wget",
      "docker",
      "docker-compose",
      "ps",
      "top",
      "df",
      "du",
      "env",
      "code",
      "cursor",
      "vim",
      "nano"
    ]);
  }
});

// ../../packages/backend/dist/storage.js
import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from "fs";
import { join } from "path";
var StorageLayout;
var init_storage = __esm({
  "../../packages/backend/dist/storage.js"() {
    "use strict";
    init_paths();
    StorageLayout = class {
      constructor(root) {
        this.root = root ?? pointerRoot();
      }
      rootDir() {
        return this.root;
      }
      sessionsDir() {
        return join(this.root, "sessions");
      }
      sessionFile(id) {
        return join(this.sessionsDir(), `${id}.json`);
      }
      sessionIndexFile() {
        return join(this.sessionsDir(), "index.json");
      }
      capturesDir() {
        return join(this.root, "captures");
      }
      logsDir() {
        return join(this.root, "logs");
      }
      settingsFile() {
        return join(this.root, "settings.json");
      }
      drawerDir() {
        return join(this.root, "drawer");
      }
      ensureDirs() {
        for (const dir of [
          this.root,
          this.sessionsDir(),
          this.capturesDir(),
          this.logsDir(),
          this.drawerDir()
        ]) {
          if (!existsSync(dir)) {
            mkdirSync(dir, { recursive: true });
          }
        }
      }
      readSessionIndex() {
        const fp = this.sessionIndexFile();
        if (!existsSync(fp))
          return [];
        try {
          const raw = readFileSync(fp, "utf-8");
          return JSON.parse(raw);
        } catch {
          return [];
        }
      }
      writeSessionIndex(entries) {
        writeFileSync(this.sessionIndexFile(), JSON.stringify(entries, null, 2), "utf-8");
      }
      readSessionFile(id) {
        const fp = this.sessionFile(id);
        if (!existsSync(fp))
          return null;
        try {
          return JSON.parse(readFileSync(fp, "utf-8"));
        } catch {
          return null;
        }
      }
      listSessionFiles() {
        const dir = this.sessionsDir();
        if (!existsSync(dir))
          return [];
        return readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json");
      }
    };
  }
});

// ../../packages/backend/dist/settings.js
import { readFileSync as readFileSync2, writeFileSync as writeFileSync2, existsSync as existsSync2 } from "fs";
function settingsFilePath() {
  const root = pointerRoot();
  return `${root}/settings.json`;
}
function loadSettings() {
  const fp = settingsFilePath();
  if (!existsSync2(fp)) {
    writeFileSync2(fp, JSON.stringify(cachedSettings, null, 2), "utf-8");
    return cachedSettings;
  }
  try {
    const raw = readFileSync2(fp, "utf-8");
    const parsed = JSON.parse(raw);
    cachedSettings = { ...DEFAULT_SETTINGS, ...parsed, privacy: { ...DEFAULT_SETTINGS.privacy, ...parsed.privacy ?? {} } };
    return cachedSettings;
  } catch {
    return cachedSettings;
  }
}
function saveSettings(partial) {
  const current = loadSettings();
  const merged = {
    ...current,
    ...partial,
    privacy: { ...current.privacy, ...partial.privacy ?? {} },
    updatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  const fp = settingsFilePath();
  writeFileSync2(fp, JSON.stringify(merged, null, 2), "utf-8");
  cachedSettings = merged;
  return merged;
}
function getDefaultSettings() {
  return { ...DEFAULT_SETTINGS };
}
function migrateFromLegacy() {
  const oldPath = `${homeDir()}/.pointer-panel/settings.json`;
  const newPath = settingsFilePath();
  if (existsSync2(oldPath) && !existsSync2(newPath)) {
    try {
      const raw = readFileSync2(oldPath, "utf-8");
      const parsed = JSON.parse(raw);
      saveSettings(parsed);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
var DEFAULT_SETTINGS, cachedSettings;
var init_settings = __esm({
  "../../packages/backend/dist/settings.js"() {
    "use strict";
    init_paths();
    DEFAULT_SETTINGS = {
      theme: "dark",
      dockMode: "cursor",
      triggerMode: "hotkey",
      hotkey: "Alt+Space",
      provider: "anthropic",
      model: "claude-sonnet-4-20250514",
      privacy: {
        redactSensitiveData: true,
        sensitivePatterns: [],
        allowClipboardAccess: true,
        allowScreenCapture: true,
        anonymizeTelemetry: true
      },
      miniWindowWidth: 180,
      miniWindowHeight: 48,
      mainWindowWidth: 440,
      mainWindowHeight: 600,
      opacity: 0.95,
      autoStart: false,
      telemetryEnabled: false,
      lastVersion: "",
      updatedAt: null
    };
    cachedSettings = { ...DEFAULT_SETTINGS };
  }
});

// ../../packages/backend/dist/credentials.js
async function credentialStatus(providerId) {
  const envKey = `${providerId.toUpperCase()}_API_KEY`;
  if (process.env[envKey])
    return "env";
  try {
    const keytar = await import("keytar");
    const val = await keytar.getPassword("pointer-panel", providerId);
    if (val)
      return "set";
  } catch {
  }
  return "none";
}
async function credentialSet(providerId, key) {
  try {
    const keytar = await import("keytar");
    await keytar.setPassword("pointer-panel", providerId, key);
    return true;
  } catch {
    throw new Error("Keychain unavailable");
  }
}
async function credentialDelete(providerId) {
  try {
    const keytar = await import("keytar");
    await keytar.deletePassword("pointer-panel", providerId);
    return true;
  } catch {
    throw new Error("Keychain unavailable");
  }
}
async function credentialGetMasked(providerId) {
  const envKey = `${providerId.toUpperCase()}_API_KEY`;
  const envVal = process.env[envKey];
  if (envVal) {
    return envVal.length > 8 ? `${envVal.slice(0, 4)}...${envVal.slice(-4)}` : "****";
  }
  try {
    const keytar = await import("keytar");
    const val = await keytar.getPassword("pointer-panel", providerId);
    if (val) {
      return val.length > 8 ? `${val.slice(0, 4)}...${val.slice(-4)}` : "****";
    }
  } catch {
  }
  return null;
}
async function isKeychainAvailable() {
  try {
    const keytar = await import("keytar");
    return typeof keytar.getPassword === "function";
  } catch {
    return false;
  }
}
var init_credentials = __esm({
  "../../packages/backend/dist/credentials.js"() {
    "use strict";
  }
});

// ../../packages/backend/dist/accessibility/index.js
function createAccessibilityProvider() {
  if (process.env.NODE_ENV === "test" || process.env.MOCK_ACCESSIBILITY === "1") {
    return new MockAccessibilityProvider();
  }
  switch (process.platform) {
    case "darwin":
      return new MacOSAccessibilityProvider();
    case "linux":
      return new LinuxAccessibilityProvider();
    case "win32":
      return new WindowsAccessibilityProvider();
    default:
      return new MockAccessibilityProvider();
  }
}
var MacOSAccessibilityProvider, LinuxAccessibilityProvider, WindowsAccessibilityProvider, MockAccessibilityProvider;
var init_accessibility = __esm({
  "../../packages/backend/dist/accessibility/index.js"() {
    "use strict";
    MacOSAccessibilityProvider = class {
      constructor() {
        this.eventCallback = null;
      }
      async getFrontmostPid() {
        const { exec: exec2 } = await import("child_process");
        return new Promise((resolve2, reject) => {
          exec2(`osascript -e 'tell application "System Events" to get unix id of first process whose frontmost is true'`, (err, stdout) => {
            if (err)
              return reject(err);
            resolve2(parseInt(stdout.trim(), 10));
          });
        });
      }
      async getSelectedText(_pid) {
        const { exec: exec2 } = await import("child_process");
        return new Promise((resolve2, reject) => {
          exec2(`osascript -e 'tell application "System Events" to keystroke "c" using command down' && sleep 0.05`, () => {
            exec2(`pbpaste`, (err, stdout) => {
              if (err)
                return reject(err);
              resolve2(stdout.trim());
            });
          });
        });
      }
      async getSelectionBounds(_pid) {
        return { x: 0, y: 0, width: 0, height: 0 };
      }
      async replaceSelectedText(_pid, text) {
        const { exec: exec2 } = await import("child_process");
        const escaped = text.replace(/"/g, '\\"');
        return new Promise((resolve2, reject) => {
          exec2(`echo "${escaped}" | pbcopy && osascript -e 'tell application "System Events" to keystroke "v" using command down'`, (err) => {
            if (err)
              return reject(err);
            resolve2();
          });
        });
      }
      async checkTrusted() {
        const { exec: exec2 } = await import("child_process");
        return new Promise((resolve2) => {
          exec2(`osascript -e 'tell application "System Events" to get UI elements enabled'`, (err, stdout) => {
            if (err)
              return resolve2(false);
            resolve2(stdout.trim() === "true");
          });
        });
      }
      async isSecureField(_pid) {
        return false;
      }
      async startMonitoring() {
      }
      async stopMonitoring() {
      }
      onEvent(callback) {
        this.eventCallback = callback;
      }
      removeEventListener() {
        this.eventCallback = null;
      }
    };
    LinuxAccessibilityProvider = class {
      async getFrontmostPid() {
        const { exec: exec2 } = await import("child_process");
        return new Promise((resolve2, reject) => {
          exec2(`xdotool getactivewindow getwindowpid`, (err, stdout) => {
            if (err)
              return reject(err);
            resolve2(parseInt(stdout.trim(), 10));
          });
        });
      }
      async getSelectedText(_pid) {
        const { exec: exec2 } = await import("child_process");
        return new Promise((resolve2, reject) => {
          exec2(`xclip -o -selection primary 2>/dev/null || xclip -o -selection clipboard 2>/dev/null || echo ""`, (err, stdout) => {
            if (err)
              return reject(err);
            resolve2(stdout.trim());
          });
        });
      }
      async getSelectionBounds(_pid) {
        return { x: 0, y: 0, width: 0, height: 0 };
      }
      async replaceSelectedText(_pid, text) {
        const { exec: exec2 } = await import("child_process");
        const escaped = text.replace(/"/g, '\\"');
        return new Promise((resolve2, reject) => {
          exec2(`echo "${escaped}" | xclip -selection clipboard && xdotool key ctrl+v`, (err) => {
            if (err)
              return reject(err);
            resolve2();
          });
        });
      }
      async checkTrusted() {
        return true;
      }
      async isSecureField(_pid) {
        return false;
      }
      async startMonitoring() {
      }
      async stopMonitoring() {
      }
      onEvent(_callback) {
      }
      removeEventListener() {
      }
    };
    WindowsAccessibilityProvider = class {
      async getFrontmostPid() {
        return 0;
      }
      async getSelectedText(_pid) {
        return "";
      }
      async getSelectionBounds(_pid) {
        return { x: 0, y: 0, width: 0, height: 0 };
      }
      async replaceSelectedText(_pid, _text) {
      }
      async checkTrusted() {
        return false;
      }
      async isSecureField(_pid) {
        return false;
      }
      async startMonitoring() {
      }
      async stopMonitoring() {
      }
      onEvent(_callback) {
      }
      removeEventListener() {
      }
    };
    MockAccessibilityProvider = class {
      async getFrontmostPid() {
        return 12345;
      }
      async getSelectedText(_pid) {
        return "mock selected text";
      }
      async getSelectionBounds(_pid) {
        return { x: 100, y: 200, width: 300, height: 20 };
      }
      async replaceSelectedText(_pid, _text) {
      }
      async checkTrusted() {
        return true;
      }
      async isSecureField(_pid) {
        return false;
      }
      async startMonitoring() {
      }
      async stopMonitoring() {
      }
      onEvent(_callback) {
      }
      removeEventListener() {
      }
    };
  }
});

// ../../packages/backend/dist/session/truncate.js
function estimateTokens(text) {
  return Math.ceil(text.length / 4);
}
function truncateMessages(messages, options) {
  const { maxTokens } = options;
  let totalTokens = 0;
  const result = [];
  for (const msg of messages) {
    const tokens = estimateTokens(msg.content ?? "");
    if (totalTokens + tokens > maxTokens)
      break;
    totalTokens += tokens;
    result.push(msg);
  }
  return result;
}
function truncateSession(session2, options) {
  return {
    ...session2,
    messages: truncateMessages(session2.messages, options)
  };
}
var init_truncate = __esm({
  "../../packages/backend/dist/session/truncate.js"() {
    "use strict";
  }
});

// ../../packages/backend/dist/session/index.js
import { writeFileSync as writeFileSync3, readFileSync as readFileSync3, existsSync as existsSync3, readdirSync as readdirSync2, unlinkSync, rmSync, mkdirSync as mkdirSync2 } from "fs";
import { join as join2 } from "path";
function generateId() {
  return `ses_${Date.now()}`;
}
function nowSecs() {
  return Math.floor(Date.now() / 1e3);
}
function computePreview(session2) {
  for (const msg of session2.messages) {
    if (msg.role === "user") {
      const trimmed = msg.content.trim();
      if (trimmed) {
        const preview = trimmed.slice(0, PREVIEW_LEN);
        return trimmed.length > PREVIEW_LEN ? `${preview}...` : preview;
      }
    }
  }
  for (const msg of session2.messages) {
    if (msg.role === "assistant") {
      const trimmed = msg.content.trim();
      if (trimmed) {
        const preview = trimmed.slice(0, PREVIEW_LEN);
        return trimmed.length > PREVIEW_LEN ? `${preview}...` : preview;
      }
    }
  }
  return "";
}
function toSummary(session2) {
  return {
    id: session2.id,
    mode: session2.mode,
    provider: session2.provider,
    status: session2.status,
    preview: computePreview(session2),
    createdAt: session2.createdAt
  };
}
function writeAtomic(path, content) {
  const tmp = path.replace(/\.json$/, ".tmp");
  writeFileSync3(tmp, content, "utf-8");
  writeFileSync3(path, content, "utf-8");
  try {
    unlinkSync(tmp);
  } catch {
  }
}
function loadIndex(storage) {
  const path = storage.sessionIndexFile();
  if (!existsSync3(path))
    return [];
  try {
    const raw = readFileSync3(path, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}
function saveIndex(storage, entries) {
  const json = JSON.stringify(entries, null, 2);
  writeAtomic(storage.sessionIndexFile(), json);
}
function updateIndex(storage, session2) {
  const summary = toSummary(session2);
  const entries = loadIndex(storage).filter((e) => e.id !== session2.id);
  entries.unshift(summary);
  entries.splice(INDEX_MAX);
  saveIndex(storage, entries);
}
function rebuildIndex(storage) {
  const dir = storage.sessionsDir();
  if (!existsSync3(dir))
    return [];
  const summaries = [];
  for (const entry of readdirSync2(dir)) {
    if (!entry.endsWith(".json") || entry === "index.json")
      continue;
    if (!entry.startsWith("ses_"))
      continue;
    const fp = join2(dir, entry);
    try {
      const raw = readFileSync3(fp, "utf-8");
      const s = JSON.parse(raw);
      summaries.push(toSummary(s));
    } catch {
    }
  }
  summaries.sort((a, b) => b.createdAt - a.createdAt);
  summaries.splice(INDEX_MAX);
  saveIndex(storage, summaries);
  return summaries;
}
function saveSession(storage, session2) {
  const path = storage.sessionFile(session2.id);
  const json = JSON.stringify(session2, null, 2);
  writeAtomic(path, json);
  updateIndex(storage, session2);
}
function loadSession(storage, id) {
  const path = storage.sessionFile(id);
  if (!existsSync3(path)) {
    throw new AppError({ code: "SESSION_NOT_FOUND", message: `Session ${id} not found`, recoverable: true });
  }
  try {
    const raw = readFileSync3(path, "utf-8");
    return JSON.parse(raw);
  } catch {
    throw new AppError({ code: "SESSION_CORRUPT", message: `Session file ${id} is corrupted`, recoverable: false });
  }
}
function loadLastSession(storage) {
  let entries = loadIndex(storage);
  if (entries.length === 0) {
    entries = rebuildIndex(storage);
  }
  if (entries.length === 0) {
    throw new AppError({ code: "SESSION_NOT_FOUND", message: "No sessions found", recoverable: true });
  }
  return loadSession(storage, entries[0].id);
}
function listSessions(storage, limit) {
  const max = limit ?? INDEX_MAX;
  let entries = loadIndex(storage);
  if (entries.length === 0) {
    entries = rebuildIndex(storage);
  }
  return entries.slice(0, max);
}
function clearHistory(storage, scope) {
  const dirs = [];
  switch (scope) {
    case "sessions":
      dirs.push(storage.sessionsDir());
      break;
    case "captures":
      dirs.push(storage.capturesDir());
      break;
    case "logs":
      dirs.push(storage.logsDir());
      break;
    case "all":
      dirs.push(storage.sessionsDir(), storage.capturesDir(), storage.logsDir());
      break;
    default:
      throw new AppError({ code: "INVALID_SCOPE", message: "Scope must be one of: sessions, captures, logs, all", recoverable: true });
  }
  for (const dir of dirs) {
    if (existsSync3(dir)) {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync2(dir, { recursive: true });
    }
  }
}
var PREVIEW_LEN, INDEX_MAX;
var init_session = __esm({
  "../../packages/backend/dist/session/index.js"() {
    "use strict";
    init_error();
    init_truncate();
    PREVIEW_LEN = 120;
    INDEX_MAX = 50;
  }
});

// ../../packages/backend/dist/provider/opencode.js
var OpenCodeProvider;
var init_opencode = __esm({
  "../../packages/backend/dist/provider/opencode.js"() {
    "use strict";
    OpenCodeProvider = {
      id: "opencode",
      label: "OpenCode",
      kind: "cli",
      defaultModel: "",
      availableModels: [],
      supportsImages: false,
      supportsSession: false,
      supportsAgentMode: false,
      buildCommand(prompt) {
        return {
          command: "opencode",
          args: ["run", prompt]
        };
      }
    };
  }
});

// ../../packages/backend/dist/provider/codex.js
var CodexProvider;
var init_codex = __esm({
  "../../packages/backend/dist/provider/codex.js"() {
    "use strict";
    CodexProvider = {
      id: "codex",
      label: "Codex CLI",
      kind: "cli",
      defaultModel: "",
      availableModels: [],
      supportsImages: false,
      supportsSession: false,
      supportsAgentMode: false,
      buildCommand(prompt) {
        return {
          command: "codex",
          args: ["-p", prompt]
        };
      }
    };
  }
});

// ../../packages/backend/dist/provider/chatgpt.js
var MODELS, ChatGptProvider;
var init_chatgpt = __esm({
  "../../packages/backend/dist/provider/chatgpt.js"() {
    "use strict";
    MODELS = [
      { id: "gpt-4o", label: "GPT-4o", contextWindow: 128e3, supportsAgent: true },
      { id: "gpt-4o-mini", label: "GPT-4o Mini", contextWindow: 128e3, supportsAgent: true },
      { id: "gpt-4-turbo", label: "GPT-4 Turbo", contextWindow: 128e3, supportsAgent: true },
      { id: "gpt-4", label: "GPT-4", contextWindow: 8192, supportsAgent: true },
      { id: "gpt-3.5-turbo", label: "GPT-3.5 Turbo", contextWindow: 16385, supportsAgent: true }
    ];
    ChatGptProvider = {
      id: "chatgpt",
      label: "ChatGPT",
      kind: "httpApi",
      defaultModel: "gpt-4o",
      availableModels: MODELS,
      supportsImages: true,
      supportsSession: true,
      supportsAgentMode: true,
      buildChatRequest(prompt, model, apiKey) {
        return {
          url: "https://api.openai.com/v1/chat/completions",
          method: "POST",
          headers: [
            ["Authorization", `Bearer ${apiKey}`],
            ["Content-Type", "application/json"]
          ],
          body: {
            model,
            messages: [{ role: "user", content: prompt }],
            stream: true,
            max_tokens: 4096
          },
          stream: true
        };
      }
    };
  }
});

// ../../packages/backend/dist/provider/claude.js
var MODELS2, ClaudeProvider;
var init_claude = __esm({
  "../../packages/backend/dist/provider/claude.js"() {
    "use strict";
    MODELS2 = [
      { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", contextWindow: 2e5, supportsAgent: true },
      { id: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet", contextWindow: 2e5, supportsAgent: true },
      { id: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku", contextWindow: 2e5, supportsAgent: true }
    ];
    ClaudeProvider = {
      id: "claude",
      label: "Claude",
      kind: "httpApi",
      defaultModel: "claude-sonnet-4-20250514",
      availableModels: MODELS2,
      supportsImages: true,
      supportsSession: true,
      supportsAgentMode: true,
      buildChatRequest(prompt, model, apiKey) {
        return {
          url: "https://api.anthropic.com/v1/messages",
          method: "POST",
          headers: [
            ["x-api-key", apiKey],
            ["anthropic-version", "2023-06-01"],
            ["Content-Type", "application/json"]
          ],
          body: {
            model,
            max_tokens: 4096,
            messages: [{ role: "user", content: prompt }],
            stream: true
          },
          stream: true
        };
      }
    };
  }
});

// ../../packages/backend/dist/provider/gemini.js
var MODELS3, GeminiProvider;
var init_gemini = __esm({
  "../../packages/backend/dist/provider/gemini.js"() {
    "use strict";
    MODELS3 = [
      { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", contextWindow: 1e6, supportsAgent: false },
      { id: "gemini-1.5-pro", label: "Gemini 1.5 Pro", contextWindow: 2e6, supportsAgent: false },
      { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash", contextWindow: 1e6, supportsAgent: false }
    ];
    GeminiProvider = {
      id: "gemini",
      label: "Gemini",
      kind: "httpApi",
      defaultModel: "gemini-2.0-flash",
      availableModels: MODELS3,
      supportsImages: true,
      supportsSession: false,
      supportsAgentMode: false,
      buildChatRequest(prompt, model, apiKey) {
        return {
          url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${apiKey}`,
          method: "POST",
          headers: [
            ["Content-Type", "application/json"]
          ],
          body: {
            contents: [
              { parts: [{ text: prompt }] }
            ]
          },
          stream: true
        };
      }
    };
  }
});

// ../../packages/backend/dist/provider/openrouter.js
var MODELS4, OpenRouterProvider;
var init_openrouter = __esm({
  "../../packages/backend/dist/provider/openrouter.js"() {
    "use strict";
    MODELS4 = [
      { id: "openai/gpt-4o", label: "GPT-4o (OpenRouter)", contextWindow: 128e3, supportsAgent: true },
      { id: "anthropic/claude-sonnet-4", label: "Claude Sonnet 4 (OpenRouter)", contextWindow: 2e5, supportsAgent: true },
      { id: "google/gemini-2.0-flash", label: "Gemini 2.0 Flash (OpenRouter)", contextWindow: 1e6, supportsAgent: false }
    ];
    OpenRouterProvider = {
      id: "openrouter",
      label: "OpenRouter",
      kind: "httpApi",
      defaultModel: "openai/gpt-4o",
      availableModels: MODELS4,
      supportsImages: true,
      supportsSession: true,
      supportsAgentMode: true,
      buildChatRequest(prompt, model, apiKey) {
        return {
          url: "https://openrouter.ai/api/v1/chat/completions",
          method: "POST",
          headers: [
            ["Authorization", `Bearer ${apiKey}`],
            ["Content-Type", "application/json"],
            ["HTTP-Referer", "https://pointer.panel"],
            ["X-Title", "Pointer"]
          ],
          body: {
            model,
            messages: [{ role: "user", content: prompt }],
            stream: true,
            max_tokens: 4096
          },
          stream: true
        };
      }
    };
  }
});

// ../../packages/backend/dist/provider/index.js
import { execSync } from "child_process";
function cancelCurrentProvider() {
  if (activeState.current) {
    activeState.current.controller.abort();
    activeState.current = null;
  }
}
function setActiveProvider(sessionId, controller) {
  cancelCurrentProvider();
  activeState.current = { sessionId, controller };
}
function clearActiveProvider() {
  activeState.current = null;
}
function getActiveSessionId() {
  return activeState.current?.sessionId ?? null;
}
function detectBinary(name) {
  try {
    const output = execSync(`which ${name}`, { encoding: "utf-8", stdio: "pipe" }).trim();
    return output || null;
  } catch {
    return null;
  }
}
function detectProviders() {
  const providers = [];
  for (const cfg of CLI_PROVIDERS) {
    const path = detectBinary(cfg.id);
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "cli",
      available: path !== null,
      path: path ?? "",
      credentialStatus: "none",
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models
    });
  }
  for (const cfg of API_PROVIDERS) {
    const status = void 0;
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "httpApi",
      available: false,
      path: "",
      credentialStatus: "none",
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models
    });
  }
  return providers;
}
async function detectProvidersAsync() {
  const providers = [];
  for (const cfg of CLI_PROVIDERS) {
    const path = detectBinary(cfg.id);
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "cli",
      available: path !== null,
      path: path ?? "",
      credentialStatus: "none",
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models
    });
  }
  for (const cfg of API_PROVIDERS) {
    const status = await credentialStatus(cfg.id);
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "httpApi",
      available: status === "set" || status === "env",
      path: "",
      credentialStatus: status,
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models
    });
  }
  return providers;
}
function getAdapter(id) {
  switch (id) {
    case "opencode":
      return OpenCodeProvider;
    case "codex":
      return CodexProvider;
    case "chatgpt":
      return ChatGptProvider;
    case "claude":
      return ClaudeProvider;
    case "gemini":
      return GeminiProvider;
    case "openrouter":
      return OpenRouterProvider;
    default:
      return null;
  }
}
function resolveModel(providerId, providerModels) {
  const override = providerModels[providerId];
  if (override && override.length > 0)
    return override;
  const adapter = getAdapter(providerId);
  if (adapter)
    return adapter.defaultModel;
  return "unknown";
}
var activeState, CLI_PROVIDERS, API_PROVIDERS;
var init_provider = __esm({
  "../../packages/backend/dist/provider/index.js"() {
    "use strict";
    init_credentials();
    init_opencode();
    init_codex();
    init_chatgpt();
    init_claude();
    init_gemini();
    init_openrouter();
    activeState = { current: null };
    CLI_PROVIDERS = [
      { id: "opencode", label: "OpenCode", supportsImages: false, supportsSession: false, supportsAgent: false, models: [] },
      { id: "codex", label: "Codex CLI", supportsImages: false, supportsSession: false, supportsAgent: false, models: [] }
    ];
    API_PROVIDERS = [
      { id: "chatgpt", label: "ChatGPT", supportsImages: true, supportsSession: true, supportsAgent: true, models: ChatGptProvider.availableModels },
      { id: "claude", label: "Claude", supportsImages: true, supportsSession: true, supportsAgent: true, models: ClaudeProvider.availableModels },
      { id: "gemini", label: "Gemini", supportsImages: true, supportsSession: false, supportsAgent: false, models: GeminiProvider.availableModels },
      { id: "openrouter", label: "OpenRouter", supportsImages: true, supportsSession: true, supportsAgent: true, models: OpenRouterProvider.availableModels }
    ];
  }
});

// ../../packages/backend/dist/provider/health.js
async function probeProviderHealth(providerId) {
  const start = Date.now();
  try {
    const status = await credentialStatus(providerId);
    if (status === "none") {
      return { healthy: false, pingMs: 0, error: "No credentials configured" };
    }
    const adapter = getAdapter(providerId);
    if (!adapter) {
      return { healthy: false, pingMs: 0, error: "Unknown provider" };
    }
    if (adapter.kind === "cli") {
      const { execSync: execSync6 } = await import("child_process");
      try {
        execSync6(`which ${adapter.id}`, { stdio: "ignore" });
        return { healthy: true, pingMs: Date.now() - start };
      } catch {
        return { healthy: false, pingMs: 0, error: "CLI binary not found" };
      }
    }
    const pingMs = Date.now() - start;
    return { healthy: true, pingMs };
  } catch (err) {
    return { healthy: false, pingMs: Date.now() - start, error: String(err) };
  }
}
async function pingProvider(providerId) {
  const health = await probeProviderHealth(providerId);
  return health.healthy;
}
var init_health = __esm({
  "../../packages/backend/dist/provider/health.js"() {
    "use strict";
    init_credentials();
    init_provider();
  }
});

// ../../packages/backend/dist/provider/router.js
function resolveProviderChain(primaryId) {
  const chain = FAILOVER_CHAIN[primaryId] ?? [];
  return [primaryId, ...chain];
}
function isAuthAppError(errorCode) {
  switch (errorCode) {
    case "CREDENTIAL_INVALID":
    case "RATE_LIMITED":
      return false;
    case "PROVIDER_TIMEOUT":
    case "NETWORK_ERROR":
    case "API_ERROR":
      return true;
    default:
      return false;
  }
}
async function resolveAvailableProvider(chain) {
  for (const providerId of chain) {
    const adapter = getAdapter(providerId);
    if (!adapter)
      continue;
    if (adapter.kind === "cli") {
      return { providerId, apiKey: "" };
    }
    const status = await credentialStatus(providerId);
    if (status === "set" || status === "env") {
      const envKey = `${providerId.toUpperCase()}_API_KEY`;
      let apiKey = process.env[envKey] ?? "";
      if (!apiKey) {
        try {
          const keytar = await import("keytar");
          apiKey = await keytar.getPassword("pointer-panel", providerId) ?? "";
        } catch {
        }
      }
      if (apiKey) {
        return { providerId, apiKey };
      }
    }
  }
  return null;
}
var FAILOVER_CHAIN;
var init_router = __esm({
  "../../packages/backend/dist/provider/router.js"() {
    "use strict";
    init_provider();
    init_credentials();
    FAILOVER_CHAIN = {
      opencode: ["codex", "chatgpt", "claude"],
      codex: ["opencode", "chatgpt", "claude"],
      chatgpt: ["claude", "gemini"],
      claude: ["chatgpt", "gemini"],
      gemini: ["chatgpt", "claude"]
    };
  }
});

// ../../packages/backend/dist/provider/runner.js
import { spawn } from "child_process";
async function* runCliProvider(providerId, prompt, timeoutSecs, signal) {
  const adapter = getAdapter(providerId);
  if (!adapter || !adapter.buildCommand) {
    throw new AppError({ code: "UNSUPPORTED_PROVIDER", message: `Provider ${providerId} does not support CLI mode` });
  }
  const { command, args } = adapter.buildCommand(prompt);
  const timeout = (timeoutSecs ?? DEFAULT_TIMEOUT_SECS) * 1e3;
  const child = spawn(command, args, {
    stdio: ["ignore", "pipe", "pipe"],
    timeout
  });
  const controller = new AbortController();
  const combinedSignal = signal ? combineSignals(signal, controller.signal) : controller.signal;
  let fullOutput = "";
  try {
    for await (const chunk of streamStdout(child, combinedSignal)) {
      fullOutput += chunk;
      yield chunk;
    }
  } finally {
    if (!child.killed) {
      child.kill();
    }
  }
  const exitCode = await new Promise((resolve2) => {
    child.on("exit", (code) => resolve2(code));
    child.on("error", () => resolve2(null));
  });
  if (exitCode !== 0 && exitCode !== null && !fullOutput) {
    throw new AppError({
      code: "PROVIDER_SPAWN_FAILED",
      message: `Provider ${providerId} exited with code ${exitCode}`,
      recoverable: true
    });
  }
  return fullOutput;
}
async function* runApiProvider(request, timeoutSecs, signal) {
  const timeout = (timeoutSecs ?? DEFAULT_TIMEOUT_SECS) * 1e3;
  const controller = new AbortController();
  const combinedSignal = signal ? combineSignals(signal, controller.signal) : controller.signal;
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  let response;
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: Object.fromEntries(request.headers),
      body: JSON.stringify(request.body),
      signal: combinedSignal
    });
  } catch (err) {
    clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new AppError({ code: "CANCELLED", message: "Request was cancelled", recoverable: true });
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("timed out") || msg.includes("timeout")) {
      throw new AppError({ code: "PROVIDER_TIMEOUT", message: `Provider did not respond within ${timeout / 1e3}s`, recoverable: true });
    }
    throw new AppError({ code: "NETWORK_ERROR", message: "Could not connect to provider API", recoverable: true, debug: { error: msg } });
  } finally {
    clearTimeout(timeoutId);
  }
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const errCode = response.status === 401 ? "CREDENTIAL_INVALID" : response.status === 429 ? "RATE_LIMITED" : "API_ERROR";
    throw new AppError({
      code: errCode,
      message: `Provider returned HTTP ${response.status}: ${body}`,
      recoverable: true
    });
  }
  if (!response.body) {
    throw new AppError({ code: "API_ERROR", message: "No response body from provider", recoverable: true });
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const providerId = extractProviderIdFromUrl(request.url);
  let fullOutput = "";
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done)
        break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":"))
          continue;
        const delta = extractSSEDelta(providerId, trimmed);
        if (delta !== null) {
          fullOutput += delta;
          yield delta;
        }
      }
    }
    if (buffer.trim()) {
      const delta = extractSSEDelta(providerId, buffer.trim());
      if (delta !== null) {
        fullOutput += delta;
        yield delta;
      }
    }
    return fullOutput;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new AppError({ code: "CANCELLED", message: "Request was cancelled by user", recoverable: true });
    }
    throw err;
  } finally {
    reader.releaseLock();
  }
}
async function* streamStdout(child, signal) {
  if (!child.stdout)
    return;
  const reader = child.stdout;
  const chunks = [];
  let resolveChunk = null;
  let waitForChunk;
  reader.on("data", (data) => {
    const text = data.toString("utf-8");
    if (resolveChunk) {
      resolveChunk(text);
      resolveChunk = null;
    } else {
      chunks.push(text);
    }
  });
  reader.on("end", () => {
    if (resolveChunk) {
      resolveChunk(null);
      resolveChunk = null;
    }
  });
  reader.on("error", () => {
    if (resolveChunk) {
      resolveChunk(null);
      resolveChunk = null;
    }
  });
  signal.addEventListener("abort", () => {
    if (!child.killed)
      child.kill();
    if (resolveChunk) {
      resolveChunk(null);
      resolveChunk = null;
    }
  });
  while (true) {
    if (signal.aborted)
      break;
    if (chunks.length > 0) {
      yield chunks.shift();
    } else {
      waitForChunk = new Promise((resolve2) => {
        resolveChunk = resolve2;
      });
      const chunk = await waitForChunk;
      if (chunk === null)
        break;
      yield chunk;
    }
  }
}
function extractProviderIdFromUrl(url) {
  if (url.includes("openai.com"))
    return "chatgpt";
  if (url.includes("anthropic.com"))
    return "claude";
  if (url.includes("googleapis.com") || url.includes("generativelanguage"))
    return "gemini";
  if (url.includes("openrouter.ai"))
    return "openrouter";
  return "chatgpt";
}
function extractSSEDelta(providerId, line) {
  const data = line.startsWith("data: ") ? line.slice(6) : line;
  if (data.trim() === "[DONE]")
    return null;
  let json;
  try {
    json = JSON.parse(data);
  } catch {
    return null;
  }
  switch (providerId) {
    case "chatgpt":
    case "openrouter": {
      const choices = json["choices"];
      if (!choices || choices.length === 0)
        return null;
      const delta = choices[0]["delta"];
      if (!delta)
        return null;
      const content = delta["content"];
      return typeof content === "string" ? content : null;
    }
    case "claude": {
      if (json["type"] !== "content_block_delta")
        return null;
      const delta = json["delta"];
      if (!delta)
        return null;
      const text = delta["text"];
      return typeof text === "string" ? text : null;
    }
    case "gemini": {
      const candidates = json["candidates"];
      if (!candidates || candidates.length === 0)
        return null;
      const content = candidates[0]["content"];
      if (!content)
        return null;
      const parts = content["parts"];
      if (!parts || parts.length === 0)
        return null;
      const text = parts[0]["text"];
      return typeof text === "string" ? text : null;
    }
    default:
      return null;
  }
}
function combineSignals(...signals) {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      return controller.signal;
    }
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return controller.signal;
}
var DEFAULT_TIMEOUT_SECS;
var init_runner = __esm({
  "../../packages/backend/dist/provider/runner.js"() {
    "use strict";
    init_provider();
    init_error();
    DEFAULT_TIMEOUT_SECS = 120;
  }
});

// ../../packages/backend/dist/context/index.js
import { execSync as execSync2 } from "child_process";
import { existsSync as existsSync4 } from "fs";
function getActiveApp() {
  try {
    const output = execSync2(`osascript -e 'tell application "System Events" to get {name, bundle identifier} of first process whose frontmost is true'`, { encoding: "utf-8", timeout: 5e3 }).trim();
    const parts = output.split(", ");
    return {
      name: parts[0] || "unknown",
      bundleId: parts[1] || "unknown"
    };
  } catch {
    return { name: "unknown", bundleId: "unknown" };
  }
}
function getClipboard() {
  try {
    return execSync2("pbpaste", { encoding: "utf-8", timeout: 2e3 }).trim();
  } catch {
    return "";
  }
}
function getMousePositionOs() {
  try {
    const output = execSync2(`osascript -e 'tell application "System Events" to get position of mouse'`, { encoding: "utf-8", timeout: 2e3 }).trim();
    const parts = output.split(", ");
    return {
      x: parseFloat(parts[0]) || 0,
      y: parseFloat(parts[1]) || 0
    };
  } catch {
    return { x: 0, y: 0 };
  }
}
function getCursorPosition() {
  return getMousePositionOs();
}
function captureContext(mode) {
  const { x: cursorX, y: cursorY } = getCursorPosition();
  const { name: appName, bundleId } = getActiveApp();
  const capturedAt = nowSecs();
  const clipboard = getClipboard();
  let selectedText;
  let source;
  switch (mode) {
    case "clipboard":
      selectedText = clipboard;
      source = "clipboard";
      break;
    case "text":
      selectedText = clipboard;
      source = clipboard ? "selection" : "selection";
      break;
    default:
      selectedText = "";
      source = "manual";
  }
  return {
    mode,
    activeApp: appName,
    bundleId,
    cursorX,
    cursorY,
    selectedText,
    regionPath: null,
    source,
    capturedAt
  };
}
function captureRegion(sound) {
  const ts = Date.now();
  const filename = `region_${ts}.png`;
  const dir = `/tmp/pointer-captures`;
  if (!existsSync4(dir)) {
    execSync2(`mkdir -p ${dir}`, { stdio: "ignore" });
  }
  const path = `${dir}/${filename}`;
  const cmd = ["screencapture", "-i"];
  if (!sound)
    cmd.push("-x");
  cmd.push(path);
  try {
    execSync2(cmd.join(" "), { stdio: "ignore", timeout: 3e4 });
  } catch (err) {
    throw new AppError({
      code: "CONTEXT_CAPTURE_FAILED",
      message: "Failed to launch screencapture \u2014 may need Screen Recording permission",
      recoverable: true
    });
  }
  if (!existsSync4(path)) {
    throw new AppError({
      code: "REGION_CANCELLED",
      message: "Region capture was cancelled",
      recoverable: true
    });
  }
  return path;
}
function captureRegionCentered(width = 400, height = 400) {
  const { x: cx, y: cy } = getCursorPosition();
  const x = Math.round(cx - width / 2);
  const y = Math.round(cy - height / 2);
  const ts = Date.now();
  const filename = `region_${ts}.png`;
  const dir = `/tmp/pointer-captures`;
  if (!existsSync4(dir)) {
    execSync2(`mkdir -p ${dir}`, { stdio: "ignore" });
  }
  const path = `${dir}/${filename}`;
  try {
    execSync2(`screencapture -R ${x},${y},${width},${height} ${path}`, { stdio: "ignore", timeout: 3e4 });
  } catch {
    throw new AppError({
      code: "CONTEXT_CAPTURE_FAILED",
      message: "Failed to launch screencapture",
      recoverable: true
    });
  }
  if (!existsSync4(path)) {
    throw new AppError({
      code: "REGION_CANCELLED",
      message: "Region capture was cancelled or region was off-screen",
      recoverable: true
    });
  }
  return path;
}
var init_context = __esm({
  "../../packages/backend/dist/context/index.js"() {
    "use strict";
    init_error();
    init_session();
  }
});

// ../../packages/backend/dist/context/clipboard.js
import { execSync as execSync3 } from "child_process";
var POLL_INTERVAL_MS, ClipboardPoller;
var init_clipboard = __esm({
  "../../packages/backend/dist/context/clipboard.js"() {
    "use strict";
    POLL_INTERVAL_MS = 500;
    ClipboardPoller = class {
      constructor() {
        this.intervalId = null;
        this.lastText = "";
        this.callback = null;
      }
      start(callback) {
        this.callback = callback;
        this.lastText = this.readClipboard();
        this.intervalId = setInterval(() => {
          const current = this.readClipboard();
          if (current !== this.lastText) {
            this.lastText = current;
            this.callback?.(current);
          }
        }, POLL_INTERVAL_MS);
      }
      stop() {
        if (this.intervalId !== null) {
          clearInterval(this.intervalId);
          this.intervalId = null;
        }
        this.callback = null;
      }
      readClipboard() {
        try {
          return execSync3("pbpaste", { encoding: "utf-8", timeout: 2e3 }).trim();
        } catch {
          return "";
        }
      }
      get lastKnownText() {
        return this.lastText;
      }
    };
  }
});

// ../../packages/backend/dist/prompt.js
function buildTextPrompt(context, messages) {
  const parts = [];
  parts.push(contextHeader(context));
  const selected = context.selectedText.trim();
  if (selected) {
    parts.push(`Selected text:
${truncate(selected, MAX_TEXT_LENGTH)}`);
  }
  appendHistory(parts, messages);
  return truncateTotal(parts.join("\n\n"));
}
function buildRegionPrompt(context, messages) {
  const parts = [];
  parts.push(contextHeader(context));
  if (context.regionPath) {
    parts.push(`Screenshot: ${context.regionPath}`);
  }
  parts.push("Note: A screenshot was captured but this provider does not support image upload. The screenshot path is included above for reference. Please describe what you see in the screenshot if applicable.");
  appendHistory(parts, messages);
  return truncateTotal(parts.join("\n\n"));
}
function contextHeader(context) {
  return `App: ${context.activeApp}
Cursor: (${context.cursorX}, ${context.cursorY})`;
}
function appendHistory(parts, messages) {
  if (messages.length === 0)
    return;
  if (messages.length > MAX_HISTORY) {
    const skipped = messages.length - MAX_HISTORY;
    parts.push(`[... ${skipped} earlier messages omitted]`);
    messages = messages.slice(messages.length - MAX_HISTORY);
  }
  for (const msg of messages) {
    const role = msg.role === "user" ? "User" : msg.role === "assistant" ? "Assistant" : "System";
    const content = truncate(msg.content, MAX_MESSAGE_LENGTH);
    parts.push(`${role}: ${content}`);
  }
}
function truncate(s, max) {
  if (s.length <= max)
    return s;
  const head = s.slice(0, max);
  return `${head}... [truncated ${s.length - max} chars]`;
}
function truncateTotal(full) {
  if (full.length <= MAX_PROMPT_LENGTH)
    return full;
  const head = full.slice(0, MAX_PROMPT_LENGTH);
  const omitted = full.length - MAX_PROMPT_LENGTH;
  return `${head}...
[Prompt truncated: ${omitted} characters omitted]`;
}
var MAX_PROMPT_LENGTH, MAX_TEXT_LENGTH, MAX_HISTORY, MAX_MESSAGE_LENGTH;
var init_prompt = __esm({
  "../../packages/backend/dist/prompt.js"() {
    "use strict";
    MAX_PROMPT_LENGTH = 8e3;
    MAX_TEXT_LENGTH = 2e3;
    MAX_HISTORY = 10;
    MAX_MESSAGE_LENGTH = 2e3;
  }
});

// ../../packages/backend/dist/accessibility/commands.js
var AccessibilityState;
var init_commands = __esm({
  "../../packages/backend/dist/accessibility/commands.js"() {
    "use strict";
    init_accessibility();
    AccessibilityState = class {
      constructor() {
        this.running = false;
        this.eventChannel = null;
        this.pollTimer = null;
        this.lastText = "";
        this.lastPid = 0;
        this.provider = createAccessibilityProvider();
      }
      async start(handle) {
        if (this.running)
          return;
        this.running = true;
        this.eventChannel = handle;
        this.lastText = "";
        this.lastPid = 0;
        try {
          await this.provider.startMonitoring();
        } catch {
        }
        this.pollTimer = setInterval(async () => {
          if (!this.running)
            return;
          try {
            const pid = await this.provider.getFrontmostPid();
            const text = await this.provider.getSelectedText(pid);
            if (text && text !== this.lastText) {
              this.lastText = text;
              this.lastPid = pid;
              const bounds = await this.provider.getSelectionBounds(pid);
              const event = {
                type: "selection-changed",
                pid,
                text,
                bounds
              };
              this.eventChannel?.(event);
            }
            if (pid !== this.lastPid && this.lastPid !== 0) {
              this.lastPid = pid;
              this.eventChannel?.({ type: "focus-changed", pid, appName: String(pid) });
            }
          } catch {
          }
        }, 300);
      }
      stop() {
        this.running = false;
        if (this.pollTimer) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        this.provider.stopMonitoring();
        this.eventChannel = null;
      }
    };
  }
});

// ../../packages/backend/dist/mouse/index.js
function getMouseMonitor() {
  if (!_instance)
    _instance = new MouseMonitor();
  return _instance;
}
var MouseMonitor, _instance;
var init_mouse = __esm({
  "../../packages/backend/dist/mouse/index.js"() {
    "use strict";
    MouseMonitor = class {
      constructor() {
        this.pollTimer = null;
        this.callbacks = [];
        this.lastPos = null;
        this.running = false;
      }
      start(frequencyHz = 30) {
        if (this.running)
          return;
        this.running = true;
        const intervalMs = Math.round(1e3 / frequencyHz);
        this.pollTimer = setInterval(async () => {
          if (!this.running)
            return;
          try {
            const robot = await import("robotjs");
            const pos = robot.getMousePos();
            const current = { x: pos.x, y: pos.y };
            if (!this.lastPos || current.x !== this.lastPos.x || current.y !== this.lastPos.y) {
              this.lastPos = current;
              for (const cb of this.callbacks) {
                try {
                  cb(current);
                } catch {
                }
              }
            }
          } catch {
          }
        }, intervalMs);
      }
      stop() {
        this.running = false;
        if (this.pollTimer) {
          clearInterval(this.pollTimer);
          this.pollTimer = null;
        }
        this.lastPos = null;
      }
      onMove(cb) {
        this.callbacks.push(cb);
        return () => {
          this.callbacks = this.callbacks.filter((c) => c !== cb);
        };
      }
      get isRunning() {
        return this.running;
      }
      get currentPosition() {
        return this.lastPos;
      }
    };
    _instance = null;
  }
});

// ../../packages/backend/dist/window-manager.js
var MAIN_W, MAIN_H, MINI_W, MINI_H, SUGGESTION_W, SUGGESTION_H, TOAST_W, TOAST_H, WindowManager;
var init_window_manager = __esm({
  "../../packages/backend/dist/window-manager.js"() {
    "use strict";
    MAIN_W = 440;
    MAIN_H = 600;
    MINI_W = 180;
    MINI_H = 48;
    SUGGESTION_W = 320;
    SUGGESTION_H = 200;
    TOAST_W = 200;
    TOAST_H = 36;
    WindowManager = class {
      constructor(delegate) {
        this.dockMode = "cursor";
        this.delegate = delegate;
      }
      setDockMode(mode) {
        this.dockMode = mode;
      }
      applyDockPosition() {
        const cursor = this.delegate.getCursorPoint();
        const displays = this.delegate.getDisplays();
        const display = displays.find((d) => cursor.x >= d.bounds.x && cursor.x <= d.bounds.x + d.bounds.width && cursor.y >= d.bounds.y && cursor.y <= d.bounds.y + d.bounds.height) ?? displays[0];
        const { x: dx, y: dy, width: dw, height: dh } = display.workArea;
        const ww = MAIN_W;
        const wh = MAIN_H;
        let wx, wy;
        switch (this.dockMode) {
          case "left":
            wx = dx + 8;
            wy = dy + Math.round((dh - wh) / 2);
            break;
          case "right":
            wx = dx + dw - ww - 8;
            wy = dy + Math.round((dh - wh) / 2);
            break;
          case "cursor": {
            const offsetX = cursor.x + 20 > dx + dw ? cursor.x - ww - 20 : cursor.x + 20;
            wx = Math.max(dx, Math.min(offsetX, dx + dw - ww));
            wy = Math.max(dy, Math.min(cursor.y, dy + dh - wh));
            break;
          }
          case "floating":
          default: {
            wx = dx + dw - ww - 16;
            wy = dy + 48;
            break;
          }
        }
        this.delegate.setPosition(wx, wy);
      }
      ensureVisible() {
        const cursor = this.delegate.getCursorPoint();
        const displays = this.delegate.getDisplays();
        const display = displays.find((d) => cursor.x >= d.bounds.x && cursor.x <= d.bounds.x + d.bounds.width && cursor.y >= d.bounds.y && cursor.y <= d.bounds.y + d.bounds.height);
        if (!display)
          return;
        const pos = this.delegate.getPosition();
        const size = this.delegate.getSize();
        const { x: dx, y: dy, width: dw, height: dh } = display.workArea;
        const wx = Math.max(dx, Math.min(pos.x, dx + dw - size.width));
        const wy = Math.max(dy, Math.min(pos.y, dy + dh - size.height));
        this.delegate.setPosition(wx, wy);
      }
      computePopupPosition(popupW = SUGGESTION_W, popupH = SUGGESTION_H, offsetX = 10, offsetY = 10) {
        const cursor = this.delegate.getCursorPoint();
        const displays = this.delegate.getDisplays();
        const display = displays.find((d) => cursor.x >= d.bounds.x && cursor.x <= d.bounds.x + d.bounds.width && cursor.y >= d.bounds.y && cursor.y <= d.bounds.y + d.bounds.height) ?? displays[0];
        const { x: dx, y: dy, width: dw, height: dh } = display.workArea;
        let px = cursor.x + offsetX;
        let py = cursor.y + offsetY;
        if (px + popupW > dx + dw)
          px = cursor.x - popupW - offsetX;
        if (py + popupH > dy + dh)
          py = cursor.y - popupH - offsetY;
        px = Math.max(dx, px);
        py = Math.max(dy, py);
        return { x: Math.round(px), y: Math.round(py) };
      }
      computeToastPosition(toastW = TOAST_W, toastH = TOAST_H) {
        const cursor = this.delegate.getCursorPoint();
        return {
          x: Math.round(cursor.x - toastW / 2),
          y: Math.round(cursor.y - toastH - 20)
        };
      }
      saveWindowState() {
        const pos = this.delegate.getPosition();
        return {
          x: pos.x,
          y: pos.y,
          dockMode: this.dockMode,
          savedAt: Date.now()
        };
      }
    };
  }
});

// ../../packages/backend/dist/suggestion/classifier.js
function computeSuggestions(request, screenSize) {
  const { selectedText, selectionBounds } = request;
  const suggestions = [];
  const text = selectedText.trim();
  if (!text) {
    return { suggestions: [], selectedText: text, popupX: selectionBounds.x, popupY: selectionBounds.y + selectionBounds.height };
  }
  if (STACK_TRACE_REGEX.test(text) || ERROR_REGEX.test(text)) {
    suggestions.push({ label: "Fix this error", promptTemplate: "Fix this error:\n{text}", icon: "bug" });
    suggestions.push({ label: "Explain this error", promptTemplate: "Explain this error:\n{text}", icon: "help" });
  }
  if (API_KEY_REGEX.test(text) && text.length > 20) {
    suggestions.push({ label: "Regenerate this key", promptTemplate: "This looks like an API key or token. Suggest a replacement:\n{text}", icon: "key" });
  }
  if (URL_REGEX.test(text)) {
    suggestions.push({ label: "Open in browser", promptTemplate: "Open this URL: {text}", icon: "link" });
    suggestions.push({ label: "Summarize link", promptTemplate: "Summarize what's at this URL: {text}", icon: "summary" });
  }
  if (CODE_BLOCK_REGEX.test(text) || text.includes("{") && text.includes("}") || text.includes("function") || text.includes("class ")) {
    suggestions.push({ label: "Refactor this code", promptTemplate: "Refactor this code:\n```\n{text}\n```\nImproved version:", icon: "refactor" });
    suggestions.push({ label: "Explain this code", promptTemplate: "Explain this code:\n```\n{text}\n```", icon: "code" });
    suggestions.push({ label: "Add tests", promptTemplate: "Write tests for this code:\n```\n{text}\n```", icon: "test" });
  }
  if (STACK_TRACE_REGEX.test(text) && !suggestions.some((s) => s.label === "Analyze this log")) {
    suggestions.push({ label: "Analyze this log", promptTemplate: "Analyze this log output:\n{text}", icon: "analyze" });
  }
  if (EMAIL_REGEX.test(text)) {
    suggestions.push({ label: "Send email", promptTemplate: "Compose an email for this address: {text}", icon: "mail" });
    suggestions.push({ label: "Explain this email", promptTemplate: "Explain this email:\n{text}", icon: "help" });
  }
  if (TECH_JARGON_REGEX.test(text)) {
    suggestions.push({ label: "Explain this term", promptTemplate: "Explain what this means in simple terms:\n{text}", icon: "book" });
  }
  if (suggestions.length === 0) {
    suggestions.push({ label: "Summarize", promptTemplate: "Summarize this:\n{text}", icon: "summary" });
    suggestions.push({ label: "Explain", promptTemplate: "Explain this:\n{text}", icon: "help" });
    suggestions.push({ label: "Translate", promptTemplate: "Translate this to English:\n{text}", icon: "translate" });
    suggestions.push({ label: "Improve writing", promptTemplate: "Improve the writing of this:\n{text}", icon: "edit" });
  }
  const maxSuggestions = 5;
  const truncated = suggestions.slice(0, maxSuggestions);
  const popupX = selectionBounds.x + selectionBounds.width + 8;
  const popupY = selectionBounds.y;
  const boundedX = Math.max(0, Math.min(popupX, screenSize.width - 320));
  const boundedY = Math.max(0, Math.min(popupY, screenSize.height - 200));
  return {
    suggestions: truncated,
    selectedText: text.length > 200 ? text.slice(0, 200) + "..." : text,
    popupX: boundedX,
    popupY: boundedY
  };
}
var API_KEY_REGEX, URL_REGEX, CODE_BLOCK_REGEX, STACK_TRACE_REGEX, EMAIL_REGEX, TECH_JARGON_REGEX, ERROR_REGEX;
var init_classifier = __esm({
  "../../packages/backend/dist/suggestion/classifier.js"() {
    "use strict";
    API_KEY_REGEX = /[A-Za-z0-9_-]{20,}(?:[= ]|$)/;
    URL_REGEX = /https?:\/\/[^\s"']+/;
    CODE_BLOCK_REGEX = /```[\s\S]*?```/;
    STACK_TRACE_REGEX = /(?:Error|Exception|at\s+\w+\.\w+|in\s+\w+\.\w+:\d+)/;
    EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
    TECH_JARGON_REGEX = /\b(?:API|SDK|JSON|REST|HTTP|SSH|CLI|GUI|ORM|SQL|NoSQL|CRUD|JWT|OAuth|WebSocket|gRPC|Docker|Kubernetes|CI\/CD|DevOps|Agile|Scrum|MVP|HTTPS|TLS|SSL|DNS|AWS|GCP|Azure)\b/;
    ERROR_REGEX = /(?:error|fail|exception|crash|bug|broken|doesn't work|not working)/i;
  }
});

// ../../packages/backend/dist/suggestion/commands.js
function getSuggestionState() {
  if (!_instance2)
    _instance2 = new SuggestionState();
  return _instance2;
}
var SuggestionState, _instance2;
var init_commands2 = __esm({
  "../../packages/backend/dist/suggestion/commands.js"() {
    "use strict";
    init_classifier();
    SuggestionState = class {
      constructor() {
        this.data = null;
        this.cooldownUntil = 0;
      }
      handleTextSelection(request, screenSize) {
        if (Date.now() < this.cooldownUntil)
          return null;
        const response = computeSuggestions(request, screenSize);
        if (response.suggestions.length > 0) {
          this.data = { request, response };
          this.cooldownUntil = Date.now() + 1e3;
        }
        return response;
      }
      async triggerSelectionViaClipboard() {
        const { exec: exec2 } = await import("child_process");
        return new Promise((resolve2) => {
          exec2("pbpaste 2>/dev/null || xclip -o -selection clipboard 2>/dev/null || echo ''", (err, stdout) => {
            if (err) {
              resolve2(null);
              return;
            }
            const text = stdout.trim();
            if (!text) {
              resolve2(null);
              return;
            }
            const request = {
              pid: 0,
              selectedText: text,
              appName: "",
              selectionBounds: { x: 0, y: 0, width: 0, height: 0 }
            };
            const response = computeSuggestions(request, { width: 1920, height: 1080 });
            if (response.suggestions.length > 0) {
              this.data = { request, response };
            }
            resolve2(response);
          });
        });
      }
      getSuggestionData() {
        return this.data;
      }
      clear() {
        this.data = null;
      }
    };
    _instance2 = null;
  }
});

// ../../packages/backend/dist/suggestion/index.js
var init_suggestion = __esm({
  "../../packages/backend/dist/suggestion/index.js"() {
    "use strict";
    init_classifier();
    init_commands2();
  }
});

// ../../packages/backend/dist/voice/tts.js
import { exec } from "child_process";
function getTtsPlayer() {
  if (!_instance3)
    _instance3 = new TtsPlayer();
  return _instance3;
}
var TtsPlayer, _instance3;
var init_tts = __esm({
  "../../packages/backend/dist/voice/tts.js"() {
    "use strict";
    TtsPlayer = class {
      constructor() {
        this.process = null;
      }
      speak(text) {
        this.stop();
        return new Promise((resolve2, reject) => {
          const escaped = text.replace(/"/g, '\\"').replace(/'/g, "\\'");
          let cmd;
          switch (process.platform) {
            case "darwin":
              cmd = `say "${escaped}"`;
              break;
            case "win32":
              cmd = `powershell -Command "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak('${escaped.replace(/'/g, "''")}')"`;
              break;
            case "linux":
              cmd = `spd-say "${escaped}" 2>/dev/null || espeak "${escaped}" 2>/dev/null`;
              break;
            default:
              resolve2();
              return;
          }
          this.process = exec(cmd, (err) => {
            this.process = null;
            if (err && !err.killed)
              reject(err);
            else
              resolve2();
          });
        });
      }
      stop() {
        if (this.process) {
          this.process.kill("SIGTERM");
          this.process = null;
        }
      }
      isSpeaking() {
        return this.process !== null && this.process.exitCode === null;
      }
    };
    _instance3 = null;
  }
});

// ../../packages/backend/dist/voice/transcribe.js
import { writeFileSync as writeFileSync4, unlinkSync as unlinkSync2, existsSync as existsSync5 } from "fs";
import { join as join3 } from "path";
import { tmpdir } from "os";
import { execSync as execSync4 } from "child_process";
async function transcribeAudio(audioBase64) {
  if (!audioBase64)
    throw new Error("No audio data provided");
  const tmpFile = join3(tmpdir(), `pointer-voice-${Date.now()}.wav`);
  try {
    const buffer = Buffer.from(audioBase64, "base64");
    writeFileSync4(tmpFile, buffer);
    const whisperBin = "whisper";
    const result = execSync4(`${whisperBin} "${tmpFile}" --output-txt -`, {
      encoding: "utf-8",
      timeout: 3e4
    });
    return result.trim();
  } catch (err) {
    if (err instanceof Error) {
      err.message = `Transcription failed: ${err.message}`;
      throw err;
    }
    throw err;
  } finally {
    if (existsSync5(tmpFile)) {
      try {
        unlinkSync2(tmpFile);
      } catch {
      }
    }
  }
}
var init_transcribe = __esm({
  "../../packages/backend/dist/voice/transcribe.js"() {
    "use strict";
  }
});

// ../../packages/backend/dist/voice/index.js
var init_voice = __esm({
  "../../packages/backend/dist/voice/index.js"() {
    "use strict";
    init_tts();
    init_transcribe();
  }
});

// ../../packages/backend/dist/agent/approval.js
function getApprovalState() {
  if (!_instance4)
    _instance4 = new ApprovalState();
  return _instance4;
}
var ApprovalState, _instance4;
var init_approval = __esm({
  "../../packages/backend/dist/agent/approval.js"() {
    "use strict";
    ApprovalState = class {
      constructor() {
        this.pending = null;
        this.resolver = null;
      }
      requestApproval(tool) {
        return new Promise((resolve2) => {
          this.pending = tool;
          this.resolver = resolve2;
        });
      }
      pendingRequest() {
        return this.pending;
      }
      respond(approved) {
        if (this.resolver) {
          this.resolver(approved);
          this.resolver = null;
        }
        this.pending = null;
      }
      isPending() {
        return this.pending !== null;
      }
    };
    _instance4 = null;
  }
});

// ../../packages/backend/dist/agent/executor.js
import { readFileSync as readFileSync4, writeFileSync as writeFileSync5, existsSync as existsSync6 } from "fs";
import { execSync as execSync5 } from "child_process";
var MiniExecutor;
var init_executor = __esm({
  "../../packages/backend/dist/agent/executor.js"() {
    "use strict";
    init_paths();
    MiniExecutor = class {
      constructor() {
        this.onToolActivity = null;
      }
      async execute(toolCall) {
        const { id, name, args } = toolCall;
        this.onToolActivity?.({ tool: name, status: "running" });
        try {
          switch (name) {
            case "read_file":
              return await this.readFile(id, args);
            case "write_file":
              return await this.writeFile(id, args);
            case "run_shell":
              return await this.runShell(id, args);
            case "browser_navigate":
              return await this.browserNavigate(id, args);
            default:
              this.onToolActivity?.({ tool: name, status: "error", result: "Unknown tool" });
              return { id, success: false, output: "", error: `Unknown tool: ${name}` };
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.onToolActivity?.({ tool: name, status: "error", result: msg });
          return { id, success: false, output: "", error: msg };
        }
      }
      async readFile(id, args) {
        const path = args.path || "";
        if (!isPointerOwnedPath(path)) {
          return { id, success: false, output: "", error: `Access denied: ${path} is outside ~/.pointer` };
        }
        if (!existsSync6(path)) {
          return { id, success: false, output: "", error: `File not found: ${path}` };
        }
        const content = readFileSync4(path, "utf-8");
        const result = { id, success: true, output: content };
        this.onToolActivity?.({ tool: "read_file", status: "done", result: `${path} (${content.length} chars)` });
        return result;
      }
      async writeFile(id, args) {
        const path = args.path || "";
        const content = args.content || "";
        if (!isPointerOwnedPath(path)) {
          return { id, success: false, output: "", error: `Access denied: ${path} is outside ~/.pointer` };
        }
        writeFileSync5(path, content, "utf-8");
        const result = { id, success: true, output: `Written ${content.length} chars to ${path}` };
        this.onToolActivity?.({ tool: "write_file", status: "done", result: `${path}` });
        return result;
      }
      async runShell(id, args) {
        const command = args.command || "";
        const timeoutMs = parseInt(args.timeout || "10000", 10);
        try {
          const output = execSync5(command, {
            encoding: "utf-8",
            timeout: Math.min(timeoutMs, 3e4),
            maxBuffer: 1024 * 1024
          });
          const truncated = output.length > 2e3 ? output.slice(0, 2e3) + "\n... [truncated]" : output;
          const result = { id, success: true, output: truncated };
          this.onToolActivity?.({ tool: "run_shell", status: "done", result: truncated.slice(0, 100) });
          return result;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return { id, success: false, output: "", error: msg };
        }
      }
      async browserNavigate(id, args) {
        const url = args.url || "";
        const allowedDomains = ["https://github.com", "https://docs.github.com", "https://www.npmjs.com", "https://developer.mozilla.org"];
        const isAllowed = allowedDomains.some((d) => url.startsWith(d));
        if (!isAllowed) {
          return { id, success: false, output: "", error: `URL not in allowed domains: ${url}` };
        }
        const { exec: exec2 } = await import("child_process");
        const openCmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
        return new Promise((resolve2) => {
          exec2(`${openCmd} "${url}"`, (err) => {
            if (err) {
              resolve2({ id, success: false, output: "", error: err.message });
            } else {
              resolve2({ id, success: true, output: `Opened ${url} in browser` });
            }
          });
        });
      }
    };
  }
});

// ../../packages/backend/dist/agent/index.js
function buildSystemPrompt() {
  return `You are Pointer, an AI coding assistant. You have access to the following tools:

${TOOL_DEFINITIONS.map((t) => `- ${t.name}: ${t.description}
  Parameters: ${JSON.stringify(t.parameters)}`).join("\n")}

To use a tool, respond with a JSON block:
\`\`\`tool
{"name": "tool_name", "args": { "key": "value" }}
\`\`\`

After getting the result, continue the conversation. If you can answer without a tool, just respond normally.

IMPORTANT: Only use tools when necessary. Prefer answering directly.`;
}
async function runAgentLoop(providerId, apiKey, model, prompt, cancelFlag, onChunk, onToolActivity, onApprovalRequest) {
  const adapter = getAdapter(providerId);
  if (!adapter || adapter.kind !== "httpApi" || !adapter.buildChatRequest) {
    throw new Error(`Agent mode not supported for provider: ${providerId}`);
  }
  const approval = getApprovalState();
  const executor = new MiniExecutor();
  if (onToolActivity)
    executor.onToolActivity = onToolActivity;
  const systemPrompt = buildSystemPrompt();
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: prompt }
  ];
  let fullResponse = "";
  const startTime = Date.now();
  for (let iteration = 0; iteration < AGENT_MAX_ITERATIONS; iteration++) {
    if (cancelFlag.aborted)
      break;
    if (Date.now() - startTime > AGENT_TIMEOUT_MS)
      break;
    const chatRequest = adapter.buildChatRequest(messages[messages.length - 1].content, model, apiKey ?? "");
    const requestWithHistory = {
      ...chatRequest,
      body: {
        ...chatRequest.body,
        messages,
        stream: true
      }
    };
    let responseText = "";
    const textGenerator = runApiProvider(requestWithHistory, void 0, { aborted: false });
    for await (const chunk of textGenerator) {
      if (cancelFlag.aborted)
        break;
      if (Date.now() - startTime > AGENT_TIMEOUT_MS)
        break;
      responseText += chunk;
    }
    if (!responseText.trim())
      break;
    const toolBlock = extractToolCall(responseText);
    if (!toolBlock) {
      onChunk(responseText);
      fullResponse += responseText;
      break;
    }
    const [beforeTool, toolJson] = toolBlock;
    if (beforeTool.trim()) {
      onChunk(beforeTool);
      fullResponse += beforeTool;
    }
    const toolCall = {
      id: `tool_${iteration}_${Date.now()}`,
      name: toolJson.name,
      args: toolJson.args
    };
    const pendingRequest = {
      id: toolCall.id,
      toolName: toolCall.name,
      args: toolCall.args
    };
    onApprovalRequest?.(pendingRequest);
    const approved = await approval.requestApproval(pendingRequest);
    if (!approved) {
      messages.push({ role: "assistant", content: responseText });
      messages.push({ role: "user", content: `The tool "${toolCall.name}" was denied by the user. Please proceed without it.` });
      continue;
    }
    const result = await executor.execute(toolCall);
    messages.push({ role: "assistant", content: responseText });
    messages.push({
      role: "user",
      content: `Tool "${toolCall.name}" result: ${result.success ? result.output : `Error: ${result.error}`}`
    });
  }
  if (fullResponse === "") {
    fullResponse = "Agent completed with no final text response.";
  }
  return fullResponse;
}
function extractToolCall(text) {
  const match = text.match(/```tool\s*\n([\s\S]*?)```/);
  if (!match)
    return null;
  try {
    const parsed = JSON.parse(match[1].trim());
    if (parsed && parsed.name) {
      const before = text.slice(0, match.index);
      return [before, { name: parsed.name, args: parsed.args || {} }];
    }
  } catch {
  }
  return null;
}
var AGENT_MAX_ITERATIONS, AGENT_TIMEOUT_MS, TOOL_DEFINITIONS;
var init_agent = __esm({
  "../../packages/backend/dist/agent/index.js"() {
    "use strict";
    init_approval();
    init_executor();
    init_provider();
    init_runner();
    init_approval();
    init_executor();
    AGENT_MAX_ITERATIONS = 10;
    AGENT_TIMEOUT_MS = 12e4;
    TOOL_DEFINITIONS = [
      {
        name: "read_file",
        description: "Read the contents of a file from the pointer-owned paths",
        parameters: { type: "object", properties: { path: { type: "string", description: "Absolute path to the file" } }, required: ["path"] }
      },
      {
        name: "write_file",
        description: "Write content to a file in pointer-owned paths",
        parameters: { type: "object", properties: { path: { type: "string", description: "Absolute path" }, content: { type: "string", description: "Content to write" } }, required: ["path", "content"] }
      },
      {
        name: "run_shell",
        description: "Execute a shell command (sandboxed, with timeout)",
        parameters: { type: "object", properties: { command: { type: "string", description: "Shell command to run" }, timeout: { type: "string", description: "Timeout in ms" } }, required: ["command"] }
      },
      {
        name: "browser_navigate",
        description: "Open a URL in the default browser",
        parameters: { type: "object", properties: { url: { type: "string", description: "URL to open" } }, required: ["url"] }
      }
    ];
  }
});

// ../../packages/backend/dist/index.js
var dist_exports = {};
__export(dist_exports, {
  API_PROVIDERS: () => API_PROVIDERS,
  AccessibilityState: () => AccessibilityState,
  AppError: () => AppError,
  ApprovalState: () => ApprovalState,
  CLI_PROVIDERS: () => CLI_PROVIDERS,
  ClipboardPoller: () => ClipboardPoller,
  MAIN_H: () => MAIN_H,
  MAIN_W: () => MAIN_W,
  MINI_H: () => MINI_H,
  MINI_W: () => MINI_W,
  MiniExecutor: () => MiniExecutor,
  MouseMonitor: () => MouseMonitor,
  OS: () => OS,
  StorageLayout: () => StorageLayout,
  SuggestionState: () => SuggestionState,
  TtsPlayer: () => TtsPlayer,
  WindowManager: () => WindowManager,
  buildRegionPrompt: () => buildRegionPrompt,
  buildTextPrompt: () => buildTextPrompt,
  cancelCurrentProvider: () => cancelCurrentProvider,
  captureContext: () => captureContext,
  captureRegion: () => captureRegion,
  captureRegionCentered: () => captureRegionCentered,
  clearActiveProvider: () => clearActiveProvider,
  clearHistory: () => clearHistory,
  computePreview: () => computePreview,
  computeSuggestions: () => computeSuggestions,
  createAccessibilityProvider: () => createAccessibilityProvider,
  credentialDelete: () => credentialDelete,
  credentialGetMasked: () => credentialGetMasked,
  credentialSet: () => credentialSet,
  credentialStatus: () => credentialStatus,
  detectProviders: () => detectProviders,
  detectProvidersAsync: () => detectProvidersAsync,
  generateId: () => generateId,
  getActiveSessionId: () => getActiveSessionId,
  getAdapter: () => getAdapter,
  getApprovalState: () => getApprovalState,
  getCursorPosition: () => getCursorPosition,
  getDefaultSettings: () => getDefaultSettings,
  getMouseMonitor: () => getMouseMonitor,
  getSuggestionState: () => getSuggestionState,
  getTtsPlayer: () => getTtsPlayer,
  homeDir: () => homeDir,
  isAllowedCommand: () => isAllowedCommand,
  isAuthAppError: () => isAuthAppError,
  isKeychainAvailable: () => isKeychainAvailable,
  isPointerOwnedPath: () => isPointerOwnedPath,
  listSessions: () => listSessions,
  loadLastSession: () => loadLastSession,
  loadSession: () => loadSession,
  loadSettings: () => loadSettings,
  migrateFromLegacy: () => migrateFromLegacy,
  nowSecs: () => nowSecs,
  pingProvider: () => pingProvider,
  pointerRoot: () => pointerRoot,
  probeProviderHealth: () => probeProviderHealth,
  redactContextText: () => redactContextText,
  redactSensitive: () => redactSensitive,
  resolveAvailableProvider: () => resolveAvailableProvider,
  resolveModel: () => resolveModel,
  resolveProviderChain: () => resolveProviderChain,
  runAgentLoop: () => runAgentLoop,
  runApiProvider: () => runApiProvider,
  runCliProvider: () => runCliProvider,
  saveSession: () => saveSession,
  saveSettings: () => saveSettings,
  setActiveProvider: () => setActiveProvider,
  toSummary: () => toSummary,
  transcribeAudio: () => transcribeAudio,
  truncateMessages: () => truncateMessages,
  truncateSession: () => truncateSession
});
var init_dist = __esm({
  "../../packages/backend/dist/index.js"() {
    "use strict";
    init_paths();
    init_error();
    init_security();
    init_storage();
    init_settings();
    init_credentials();
    init_accessibility();
    init_session();
    init_provider();
    init_health();
    init_router();
    init_runner();
    init_context();
    init_clipboard();
    init_prompt();
    init_commands();
    init_mouse();
    init_window_manager();
    init_window_manager();
    init_suggestion();
    init_voice();
    init_agent();
    init_agent();
  }
});

// src/main.ts
import { app as app2, BrowserWindow as BrowserWindow2, globalShortcut, screen as screen2, session } from "electron";
import { join as join4, dirname } from "path";
import { fileURLToPath } from "url";
import { autoUpdater } from "electron-updater";

// src/ipc-handlers.ts
import { app, BrowserWindow, ipcMain, screen, shell } from "electron";
import { statSync, readFileSync as readFileSync5 } from "fs";
import { homedir as homedir2 } from "os";

// ../../packages/shared/dist/events.js
var EVENTS = {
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
  UPDATE_DOWNLOADED: "pointer://update-downloaded"
};

// src/ipc-handlers.ts
init_dist();
init_dist();
var accessibilityProvider = null;
var accessibilityState = null;
var ttsPlayer = getTtsPlayer();
function getAccessibility() {
  if (!accessibilityProvider) {
    accessibilityProvider = createAccessibilityProvider();
  }
  return accessibilityProvider;
}
function getAccessibilityState() {
  if (!accessibilityState) {
    accessibilityState = new AccessibilityState();
  }
  return accessibilityState;
}
function getMainWindow() {
  return BrowserWindow.getAllWindows()[0] ?? null;
}
function emit(channel, payload) {
  const win = getMainWindow();
  if (win) {
    win.webContents.send(channel, payload);
  }
}
function setupIpcHandlers(winCtl) {
  const storage = new StorageLayout();
  storage.ensureDirs();
  ipcMain.handle("app:initialize", async () => {
    const settings = loadSettings();
    return {
      version: app.getVersion(),
      providers: ["anthropic", "openai", "google"],
      defaultProvider: settings.provider,
      settings
    };
  });
  ipcMain.handle("app:diagnostics", async () => {
    return {
      platform: process.platform,
      arch: process.arch,
      electronVersion: process.versions.electron,
      nodeVersion: process.versions.node,
      chromeVersion: process.versions.chrome
    };
  });
  ipcMain.handle("fs:check-mtime", async (_e, path) => {
    if (!isPointerOwnedPath(path)) return 0;
    try {
      const stat = statSync(path);
      return stat.mtimeMs;
    } catch {
      return 0;
    }
  });
  ipcMain.handle("fs:read-file", async (_e, path) => {
    if (!isPointerOwnedPath(path)) {
      throw new Error("Access denied: path outside ~/.pointer");
    }
    return readFileSync5(path, "utf-8");
  });
  ipcMain.handle("fs:get-home-dir", async () => homedir2());
  ipcMain.handle("security:redact", async (_e, { text, patterns }) => {
    return redactSensitive(text, patterns);
  });
  ipcMain.handle("session:start", async (_e, { context, prompt }) => {
    const id = generateId();
    const session2 = {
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
        capturedAt: nowSecs()
      },
      messages: prompt ? [{ role: "user", content: prompt, timestamp: nowSecs() }] : [],
      createdAt: nowSecs(),
      updatedAt: nowSecs()
    };
    saveSession(storage, session2);
    return { id };
  });
  ipcMain.handle("session:replay-last", async () => {
    try {
      const session2 = loadLastSession(storage);
      return session2;
    } catch {
      return null;
    }
  });
  ipcMain.handle("session:list", async (_e, { limit }) => {
    return listSessions(storage, limit ?? 50);
  });
  ipcMain.handle("session:clear-history", async (_e, { scope }) => {
    clearHistory(storage, scope);
    return true;
  });
  ipcMain.handle("session:export-html", async (_e, { sessionId }) => {
    try {
      const data = loadSession(storage, sessionId);
      const msgs = data.messages ?? [];
      const html = `<html><body style="background:#1a1a2e;color:#e0e0e0;font-family:sans-serif;padding:20px">
        <h1>Session ${sessionId}</h1>
        ${msgs.map((m) => `<div style="margin:8px 0"><strong>${m.role}:</strong> ${m.content}</div>`).join("\n")}
      </body></html>`;
      return html;
    } catch {
      return null;
    }
  });
  ipcMain.handle("session:truncate", async (_e, { sessionId, maxTokens }) => {
    try {
      const data = loadSession(storage, sessionId);
      const truncated = truncateSession(data, { maxTokens: maxTokens ?? 4096 });
      saveSession(storage, truncated);
      return truncated;
    } catch {
      return null;
    }
  });
  ipcMain.handle("context:capture", async (_e, { mode }) => {
    const captureMode = mode ?? "text";
    const ctx = captureContext(captureMode);
    return ctx;
  });
  ipcMain.handle("context:capture-region", async (_e, { sound }) => {
    const path = captureRegion(sound ?? false);
    return { path };
  });
  ipcMain.handle("context:capture-region-centered", async (_e, { width, height }) => {
    const path = captureRegionCentered(width, height);
    return { path };
  });
  ipcMain.handle("context:get-cursor-position", async () => {
    return getCursorPosition();
  });
  ipcMain.handle("provider:status", async () => {
    return detectProvidersAsync();
  });
  ipcMain.handle("provider:set", async (_e, { providerId }) => {
    const s = saveSettings({ provider: providerId });
    return s;
  });
  ipcMain.handle("provider:send-message", async (_e, { sessionId, message }) => {
    const settings = loadSettings();
    const primaryProvider = settings.provider || "claude";
    const chain = resolveProviderChain(primaryProvider);
    const resolved = await resolveAvailableProvider(chain);
    if (!resolved) {
      const errPayload = {
        sessionId,
        error: "NO_AVAILABLE_PROVIDER",
        message: "No provider is available \u2014 check your credentials"
      };
      emit(EVENTS.PROVIDER_ERROR, errPayload);
      return null;
    }
    const { providerId, apiKey } = resolved;
    const adapter = getAdapter(providerId);
    if (!adapter) {
      const errPayload = {
        sessionId,
        error: "UNSUPPORTED_PROVIDER",
        message: `Provider ${providerId} not found`
      };
      emit(EVENTS.PROVIDER_ERROR, errPayload);
      return null;
    }
    const settings2 = loadSettings();
    const model = resolveModel(providerId, settings2.providerModels ?? {});
    const controller = new AbortController();
    setActiveProvider(sessionId, controller);
    const startPayload = { sessionId, provider: providerId };
    emit(EVENTS.PROVIDER_START, startPayload);
    const startTime = Date.now();
    try {
      let fullText = "";
      if (adapter.kind === "cli" && adapter.buildCommand) {
        const generator = runCliProvider(providerId, message, void 0, controller.signal);
        for await (const chunk of generator) {
          fullText += chunk;
          const chunkPayload = { sessionId, chunk };
          emit(EVENTS.PROVIDER_CHUNK, chunkPayload);
        }
      } else if (adapter.kind === "httpApi" && adapter.buildChatRequest) {
        const request = adapter.buildChatRequest(message, model, apiKey);
        const generator = runApiProvider(request, void 0, controller.signal);
        for await (const chunk of generator) {
          fullText += chunk;
          const chunkPayload = { sessionId, chunk };
          emit(EVENTS.PROVIDER_CHUNK, chunkPayload);
        }
      } else {
        throw new Error(`Provider ${providerId} has no build method`);
      }
      const elapsedSecs = (Date.now() - startTime) / 1e3;
      const donePayload = {
        sessionId,
        fullText,
        elapsedSecs
      };
      emit(EVENTS.PROVIDER_DONE, donePayload);
      try {
        const session2 = loadSession(storage, sessionId);
        session2.messages.push({ role: "user", content: message, timestamp: nowSecs() });
        session2.messages.push({ role: "assistant", content: fullText, timestamp: nowSecs() });
        session2.updatedAt = nowSecs();
        session2.status = "complete";
        saveSession(storage, session2);
        emit(EVENTS.SESSION_UPDATED, { sessionId });
      } catch {
      }
      return fullText;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      const errorCode = err instanceof Error && "code" in err ? err.code : "UNKNOWN_ERROR";
      const errPayload = {
        sessionId,
        error: errorCode,
        message: errorMessage
      };
      emit(EVENTS.PROVIDER_ERROR, errPayload);
      try {
        const session2 = loadSession(storage, sessionId);
        session2.status = "failed";
        session2.updatedAt = nowSecs();
        saveSession(storage, session2);
      } catch {
      }
      return null;
    } finally {
      clearActiveProvider();
    }
  });
  ipcMain.handle("provider:cancel", async () => {
    cancelCurrentProvider();
  });
  ipcMain.handle("provider:models", async (_e, { providerId }) => {
    const adapter = getAdapter(providerId);
    return adapter ? adapter.availableModels : [];
  });
  ipcMain.handle("provider:set-model", async (_e, { providerId, modelId }) => {
    const settings = loadSettings();
    const providerModels = settings.providerModels ?? {};
    providerModels[providerId] = modelId;
    saveSettings({ ...settings, providerModels });
  });
  ipcMain.handle("provider:ping", async (_e, { providerId }) => {
    return pingProvider(providerId);
  });
  ipcMain.handle("provider:health", async () => {
    const providers = ["opencode", "codex", "chatgpt", "claude", "gemini", "openrouter"];
    const results = {};
    for (const pid of providers) {
      results[pid] = await probeProviderHealth(pid);
    }
    const healthy = Object.values(results).some((r) => r.healthy);
    return { healthy, providers: results };
  });
  ipcMain.handle("settings:get", async () => loadSettings());
  ipcMain.handle("settings:update", async (_e, partial) => {
    const before = loadSettings();
    const after = saveSettings(partial);
    if (before.theme !== after.theme) {
      BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(EVENTS.SETTINGS_CHANGED, { theme: after.theme }));
    }
    return after;
  });
  ipcMain.handle("credentials:is-keychain-available", async () => {
    return isKeychainAvailable();
  });
  ipcMain.handle("credentials:status", async (_e, { providerId }) => {
    return credentialStatus(providerId);
  });
  ipcMain.handle("credentials:set", async (_e, { providerId, key }) => {
    return credentialSet(providerId, key);
  });
  ipcMain.handle("credentials:delete", async (_e, { providerId }) => {
    return credentialDelete(providerId);
  });
  ipcMain.handle("credentials:get-masked", async (_e, { providerId }) => {
    return credentialGetMasked(providerId);
  });
  ipcMain.handle("voice:speak", async (_e, { text }) => {
    await ttsPlayer.speak(text);
  });
  ipcMain.handle("voice:stop-speaking", async () => {
    ttsPlayer.stop();
  });
  ipcMain.handle("voice:is-speaking", async () => {
    return ttsPlayer.isSpeaking();
  });
  ipcMain.handle("voice:transcribe", async (_e, { audioBase64 }) => {
    return transcribeAudio(audioBase64);
  });
  ipcMain.handle("system:open-settings", async (_e, { pane }) => {
    if (process.platform === "darwin") {
      shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?${pane}`);
    } else {
      shell.openExternal("https://support.apple.com/guide/mac-help/");
    }
  });
  ipcMain.handle("window:set-position", async (_e, { x, y }) => {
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
  ipcMain.handle("window:set-size", async (_e, { width, height }) => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) {
      win.setSize(Math.round(width), Math.round(height));
    }
  });
  ipcMain.handle("agent:approve", async () => {
    getApprovalState().respond(true);
  });
  ipcMain.handle("agent:deny", async () => {
    getApprovalState().respond(false);
  });
  ipcMain.handle("accessibility:frontmost-pid", async () => {
    const ax = getAccessibility();
    return ax.getFrontmostPid();
  });
  ipcMain.handle("accessibility:selected-text", async (_e, { pid }) => {
    const ax = getAccessibility();
    return ax.getSelectedText(pid);
  });
  ipcMain.handle("accessibility:selection-bounds", async (_e, { pid }) => {
    const ax = getAccessibility();
    return ax.getSelectionBounds(pid);
  });
  ipcMain.handle("accessibility:replace-text", async (_e, { pid, text }) => {
    const ax = getAccessibility();
    await ax.replaceSelectedText(pid, text);
  });
  ipcMain.handle("accessibility:check-trusted", async () => {
    const ax = getAccessibility();
    return ax.checkTrusted();
  });
  ipcMain.handle("accessibility:is-secure-field", async (_e, { pid }) => {
    const ax = getAccessibility();
    return ax.isSecureField(pid);
  });
  ipcMain.handle("accessibility:start-monitoring", async () => {
    const state = getAccessibilityState();
    await state.start((event) => {
      emit(EVENTS.SELECTION_DETECTED, event);
    });
  });
  ipcMain.handle("accessibility:stop-monitoring", async () => {
    const state = getAccessibilityState();
    state.stop();
  });
  const suggestionState = getSuggestionState();
  ipcMain.handle("suggestion:handle-selection", async (_e, { pid, selectedText, appName, selectionBounds }) => {
    const screenSize = { width: 1920, height: 1080 };
    try {
      const s = screen.getPrimaryDisplay().workAreaSize;
      screenSize.width = s.width;
      screenSize.height = s.height;
    } catch {
    }
    return suggestionState.handleTextSelection(
      { pid, selectedText, appName, selectionBounds },
      screenSize
    );
  });
  ipcMain.handle("suggestion:trigger-clipboard", async () => {
    return suggestionState.triggerSelectionViaClipboard();
  });
  ipcMain.handle("suggestion:get-data", async () => {
    return suggestionState.getSuggestionData();
  });
  ipcMain.handle("suggestion:execute", async (_e, args) => {
    const { pid, promptTemplate, selectedText, isEditAction } = args;
    const prompt = promptTemplate.replace("{text}", selectedText);
    if (isEditAction) {
      const ax = getAccessibility();
      const { runApiProvider: runApiProvider2 } = await Promise.resolve().then(() => (init_dist(), dist_exports));
      const { getAdapter: getAdapter2, resolveModel: resolveModel2 } = await Promise.resolve().then(() => (init_dist(), dist_exports));
      const settings = loadSettings();
      const providerId = settings.provider || "claude";
      const { probeProviderHealth: probeProviderHealth2 } = await Promise.resolve().then(() => (init_dist(), dist_exports));
      const health = await probeProviderHealth2(providerId);
      if (!health.healthy) throw new Error(`Provider ${providerId} is not healthy`);
      const { credentialGetMasked: credentialGetMasked2 } = await Promise.resolve().then(() => (init_dist(), dist_exports));
      const apiKey = await credentialGetMasked2(providerId);
      const adapter = getAdapter2(providerId);
      if (!adapter || adapter.kind !== "httpApi" || !adapter.buildChatRequest) {
        throw new Error(`Provider ${providerId} not available for text generation`);
      }
      const model = resolveModel2(providerId, loadSettings().providerModels ?? {});
      const request = adapter.buildChatRequest(prompt, model, apiKey ?? "");
      let result = "";
      for await (const chunk of runApiProvider2(request, void 0, new AbortController().signal)) {
        result += chunk;
      }
      await ax.replaceSelectedText(pid, result);
      return result;
    }
    const sessionId = generateId();
    const startPayload = { sessionId, provider: "suggestion" };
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
      const model = resolveModel(pid2, loadSettings().providerModels ?? {});
      const controller = new AbortController();
      setActiveProvider(sessionId, controller);
      let fullText = "";
      if (adapter.kind === "httpApi" && adapter.buildChatRequest) {
        const request = adapter.buildChatRequest(prompt, model, apiKey ?? "");
        for await (const chunk of runApiProvider(request, void 0, controller.signal)) {
          fullText += chunk;
          emit(EVENTS.PROVIDER_CHUNK, { sessionId, chunk });
        }
      } else {
        throw new Error(`Cannot execute suggestion with provider ${pid2}`);
      }
      emit(EVENTS.PROVIDER_DONE, { sessionId, fullText, elapsedSecs: 0 });
      return fullText;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      emit(EVENTS.PROVIDER_ERROR, { sessionId, error: "SUGGESTION_FAILED", message: msg });
      return null;
    } finally {
      clearActiveProvider();
    }
  });
}

// src/main.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = dirname(__filename);
var isDev = !app2.isPackaged && process.env.NODE_ENV !== "production";
function getPreloadPath() {
  return join4(__dirname, "..", "dist", "preload.js");
}
function createMainWindow() {
  const win = new BrowserWindow2({
    width: 440,
    height: 600,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    type: "panel",
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.once("ready-to-show", () => {
    win.show();
  });
  win.on("close", (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });
  return win;
}
function createMiniWindow() {
  const win = new BrowserWindow2({
    width: 180,
    height: 48,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    hasShadow: false,
    type: "panel",
    show: false,
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.once("ready-to-show", () => {
    win.show();
  });
  return win;
}
function loadContent(win) {
  if (isDev) {
    win.loadURL("http://localhost:1420");
  } else {
    const distPath = join4(app2.getAppPath(), "renderer", "index.html");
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
function setWindowPosition(x, y) {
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
  const cursor = screen2.getCursorScreenPoint();
  const displays = screen2.getAllDisplays();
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
  const win = BrowserWindow2.getAllWindows()[0];
  win?.webContents.send(EVENTS.UPDATE_AVAILABLE, { version: info.version, releaseDate: info.releaseDate });
});
autoUpdater.on("update-not-available", () => {
  console.log("[auto-updater] no update available");
});
autoUpdater.on("download-progress", (progress) => {
  const win = BrowserWindow2.getAllWindows()[0];
  win?.webContents.send(EVENTS.UPDATE_DOWNLOAD_PROGRESS, {
    percent: progress.percent,
    bytesPerSecond: progress.bytesPerSecond,
    total: progress.total,
    transferred: progress.transferred
  });
});
autoUpdater.on("update-downloaded", (info) => {
  console.log("[auto-updater] update downloaded:", info.version);
  const win = BrowserWindow2.getAllWindows()[0];
  win?.webContents.send(EVENTS.UPDATE_DOWNLOADED, { version: info.version });
});
app2.on("ready", () => {
  setupIpcHandlers({ toggleMini, setWindowPosition, focusMainPanel, ensureVisible, isMini: () => isMini });
  mainWindow = createMainWindow();
  loadContent(mainWindow);
  globalShortcut.register("Alt+Space", () => {
    focusMainPanel();
    mainWindow?.webContents.send(EVENTS.HOTKEY_TRIGGERED);
  });
  if (!isDev) {
    autoUpdater.checkForUpdatesAndNotify();
  }
  if (process.platform === "darwin") {
    app2.dock?.hide();
  }
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: data: blob:; connect-src 'self' ipc: http://localhost:* https://*.openai.com https://api.anthropic.com https://generativelanguage.googleapis.com https://openrouter.ai https://api.github.com https://github.com https://objects.githubusercontent.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'"
        ]
      }
    });
  });
});
app2.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app2.quit();
  }
});
app2.on("activate", () => {
  if (!mainWindow && !miniWindow) {
    mainWindow = createMainWindow();
    loadContent(mainWindow);
  } else {
    focusMainPanel();
  }
});
app2.on("before-quit", () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
});
