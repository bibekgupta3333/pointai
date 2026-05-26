# Migration: Tauri v2 → Electron

> **Prerequisite**: Always run `fnm use 22` before any `pnpm`/`npm`/`npx`/`node` command to activate Node.js 22. All build, test, lint, typecheck, and dev commands depend on this.

## Why

| Pain Point | Tauri v2 | Electron |
|---|---|---|
| Rust complexity | 57 commands, 5 managed states, 18 modules | Node.js/TS — same language as frontend |
| Event system | Tauri `Emitter` trait, 16 event names | `ipcMain`/`webContents.send` — standard Node |
| Native APIs | OS-specific: `objc2` (AX), `CGEventTap` | `process.platform` branching + OS-specific helpers (`osascript`/`powershell`/`dbus`) |
| Cross-platform | Rust `cfg(target_os)` compile flags | `process.platform` + platform-conditional requires |
| Window management | `WebviewWindowBuilder` + Tauri position API | `BrowserWindow` — mature, well-documented |
| Cert signing | Apple notary + Tauri updater sig | `electron-builder` codesign + `electron-updater` |
| Dev iteration | `cargo build` (2-5 min) + `tauri dev` | `npm run dev` (seconds) |
| CI complexity | Cross-compile Rust for aarch64 + x86_64 | Single `npm run build` per arch |

## Architecture Comparison

```
┌────────────────────────────────────────────────────────────┐
│                    CURRENT (Tauri v2)                      │
│                                                            │
│  ┌──────────────────────────┐  ┌─────────────────────────┐│
│  │   React Frontend (Vite)  │  │  Rust Backend (tauri)   ││
│  │   - PanelApp.tsx         │  │   - 57 #[tauri::command] ││
│  │   - 27 components        │◄─┤  - 16 events            ││
│  │   - 7 hooks              │IPC│  - 4 managed states     ││
│  │   - useReducer state     │  │  - 4 subsystems:        ││
│  │   - framer-motion        │  │    accessibility/       ││
│  │                          │  │    provider/            ││
│  │  invoke("command")       │  │    session/             ││
│  │  listen("event")         │  │    suggestion/          ││
│  └──────────────────────────┘  └─────────────────────────┘│
└────────────────────────────────────────────────────────────┘

┌────────────────────────────────────────────────────────────┐
│                      TARGET (Electron)                    │
│                                                            │
│  ┌──────────────────────────┐  ┌─────────────────────────┐│
│  │   React Frontend (Vite)  │  │  Electron Main Process   ││
│  │   SAME CODE              │  │  TS/Node.js backend      ││
│  │   - Copy entire src/panel/│◄─┤  - ipcMain.handle()     ││
│  │   - Replace invoke/listen│IPC│  - webContents.send()   ││
│  │   - New: preload.ts      │  │  - 4 subsystems ported   ││
│  │                          │  │    as Node modules:      ││
│  │  window.electronAPI.*()  │  │    accessibility/        ││
│  │  window.electronAPI.on() │  │    provider/             ││
│  │                          │  │    session/              ││
│  │                          │  │    suggestion/           ││
│  └──────────────────────────┘  └─────────────────────────┘│
└────────────────────────────────────────────────────────────┘
```

## Monorepo Structure (pnpm workspaces + Turborepo)

**Tool choice**: `pnpm` workspaces (native, zero config) + **Turborepo** (task orchestration + caching). Turborepo gives us:
- Parallel task execution (`turbo run build --parallel`)
- Remote + local caching (skip unchanged builds in CI)
- `turbo prune` for Docker/deploy
- Built-in `--filter` for scoped commands (`turbo run test --filter=@pointer/renderer`)

```
pointer/                           # monorepo root
├── pnpm-workspace.yaml            # workspace config
├── turbo.json                     # Turborepo pipeline
├── package.json                   # root scripts, devDependencies (shared)
├── tsconfig.base.json             # base tsconfig (shared paths/module options)
├── electron-builder.yml           # build config (references packages)
│
├── apps/
│   └── desktop/                   # Electron shell (thin — just main.ts + preload)
│       ├── package.json           # "name": "@pointer/desktop"
│       ├── tsconfig.json          # extends ../../tsconfig.base.json
│       ├── src/
│       │   ├── main.ts            # App entry, BrowserWindows, lifecycle
│       │   ├── preload.ts         # Context bridge (IPC expose)
│       │   └── ipc-handlers.ts    # ALL ipcMain.handle() registrations
│       └── electron-builder.yml   # build config for just this app
│
├── packages/
│   ├── backend/                   # Electron main-process logic (pure TS)
│   │   ├── package.json           # "name": "@pointer/backend"
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts           # re-exports everything
│   │       ├── window-manager.ts  # Window create/position/toggle
│   │       ├── storage.ts         # StorageLayout (paths, FS)
│   │       ├── settings.ts        # AppSettings (electron-store)
│   │       ├── paths.ts           # Pointer-owned path checks
│   │       ├── security.ts        # Redaction, command allowlist
│   │       ├── error.ts           # AppError type
│   │       ├── context.ts         # Context capture (platform-native)
│   │       ├── events.ts          # Event name constants
│   │       ├── accessibility/
│   │       │   ├── index.ts       # AccessibilityProvider interface + factory
│   │       │   ├── macos.ts       # AX API via osascript + native addon
│   │       │   ├── windows.ts     # UI Automation via powershell
│   │       │   ├── linux.ts       # AT-SPI via dbus-send / gdbus
│   │       │   └── commands.ts    # IPC handlers for AX
│   │       ├── provider/
│   │       │   ├── index.ts       # Provider trait, detection, registry
│   │       │   ├── credentials.ts # Keytar-based credential store
│   │       │   ├── keychain.ts    # macOS Keychain wrapper
│   │       │   ├── runner.ts      # CLI provider runner
│   │       │   ├── router.ts      # Provider failover chain
│   │       │   ├── health.ts      # Health probes
│   │       │   ├── opencode.ts    # OpenCode provider
│   │       │   ├── codex.ts       # Codex provider
│   │       │   ├── chatgpt.ts     # ChatGPT HTTP provider
│   │       │   ├── claude.ts      # Claude HTTP provider
│   │       │   ├── gemini.ts      # Gemini HTTP provider
│   │       │   └── openrouter.ts  # OpenRouter HTTP provider
│   │       ├── session/
│   │       │   ├── index.ts       # Session CRUD, list, summarise
│   │       │   ├── export.ts      # HTML export
│   │       │   └── truncate.ts    # Token budget truncation
│   │       ├── suggestion/
│   │       │   ├── index.ts       # Suggestion compute
│   │       │   ├── classifier.ts  # Text classifier
│   │       │   └── commands.ts    # IPC handlers + popup windows
│   │       ├── agent/
│   │       │   ├── approval.ts    # Approval state machine
│   │       │   ├── executor.ts    # Tool executor
│   │       │   └── index.ts       # Agent loop
│   │       └── voice/
│   │           ├── tts.ts         # Cross-platform TTS (say/SAPI/espeak)
│   │           └── transcribe.ts  # Whisper + OpenAI API
│   │
│   ├── renderer/                  # React frontend (copied from src/panel/)
│   │   ├── package.json           # "name": "@pointer/renderer"
│   │   ├── tsconfig.json
│   │   ├── vite.config.ts         # scoped vite config
│   │   ├── index.html             # root HTML
│   │   └── src/
│   │       ├── main.tsx           # React entry
│   │       ├── PanelApp.tsx       # Only import changes (no Tauri)
│   │       ├── state.ts           # useReducer + types
│   │       ├── state.test.ts
│   │       ├── usePointerEvents.ts
│   │       ├── styles.css
│   │       ├── electron-api.d.ts  # type declarations for window.electronAPI
│   │       ├── components/        # 27 components (unchanged)
│   │       ├── hooks/             # 7 hooks (unchanged)
│   │       └── lib/
│   │           └── commands.ts    # Replace invoke() calls
│   │
│   └── shared/                    # IPC contract types (single source of truth)
│       ├── package.json           # "name": "@pointer/shared"
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts           # re-exports
│           ├── ipc-channels.ts    # channel name constants (used by both sides)
│           ├── ipc-payloads.ts    # request/response types per channel
│           ├── models.ts          # Session, AppSettings, ProviderInfo, etc.
│           └── events.ts          # event channel names + payload types
│
├── build/                         # Build resources (copied from src-tauri/)
│   ├── entitlements.mac.plist
│   ├── icon.icns / icon.ico / icon.png
│   └── binding.gyp                # Native C++ addon config (Phase 3)
│
├── scripts/
│   ├── notarize.js
│   └── strip-unsafe-eval.sh
│
├── vitest.workspace.ts            # vitest workspace config
├── eslint.config.js               # flat ESLint config (if not in root package.json)
└── .github/workflows/
    ├── release-electron.yml
    └── pr-checks.yml
```

### Package dependency graph

```
@pointer/desktop  ──depends on──▶  @pointer/backend
       │                                   │
       │  (preload.ts uses                 │  (internal module
       │   shared types)                   │   dependency)
       │                                   │
       ▼                                   ▼
@pointer/shared  ◀──────────────  @pointer/backend
       ▲
       │
       │  (renderer uses shared
       │   types for IPC contracts)
       │
@pointer/renderer
```

### Key monorepo config files

**`pnpm-workspace.yaml`:**
```yaml
packages:
  - "apps/*"
  - "packages/*"
```

**`turbo.json`:**
```json
{
  "$schema": "https://turbo.build/schema.json",
  "globalDependencies": ["**/.env.*local"],
  "pipeline": {
    "build": {
      "dependsOn": ["^build"],
      "outputs": ["dist/**", ".next/**", "!.next/cache/**"]
    },
    "typecheck": {
      "dependsOn": ["^build"]
    },
    "lint": {},
    "test": {
      "dependsOn": ["build"],
      "inputs": ["src/**", "test/**", "vite.config.ts", "tsconfig.json"]
    },
    "dev": {
      "cache": false,
      "persistent": true
    }
  }
}
```

**Root `package.json` scripts:**
```json
{
  "private": true,
  "scripts": {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "typecheck": "turbo run typecheck",
    "lint": "turbo run lint",
    "test": "turbo run test",
    "clean": "turbo run clean && rm -rf node_modules",
    "format": "prettier --write ."
  },
  "devDependencies": {
    "turbo": "^2",
    "prettier": "^3",
    "typescript": "^6"
  },
  "packageManager": "pnpm@9"
}
```

**`packages/shared/src/ipc-channels.ts`** (example — single source of truth):
```ts
// These channel constants are used by BOTH main process and renderer.
// Preload.ts exposes them via contextBridge using these exact strings.
export const IPC = {
  APP_INITIALIZE: "app:initialize",
  SESSION_START: "session:start",
  SESSION_LIST: "session:list",
  PROVIDER_SEND_MESSAGE: "provider:send-message",
  PROVIDER_CANCEL: "provider:cancel",
  SETTINGS_GET: "settings:get",
  SETTINGS_UPDATE: "settings:update",
  // ... all 57 channels
} as const;

export const EVENTS = {
  PROVIDER_START: "provider:start",
  PROVIDER_CHUNK: "provider:chunk",
  PROVIDER_DONE: "provider:done",
  PROVIDER_ERROR: "provider:error",
  // ... all 16 events
} as const;
```

## Tauri → Electron Mapping

### IPC: invoke() → ipcRenderer.invoke()

Every `invoke("command", { args })` becomes `window.electronAPI.command(args)`.

The preload script exposes:

```ts
// apps/desktop/src/preload.ts
contextBridge.exposeInMainWorld("electronAPI", {
  // Commands — auto-generated from ipc-handlers.ts
  initializeApp: () => ipcRenderer.invoke("app:initialize"),
  startSession: (args) => ipcRenderer.invoke("session:start", args),
  sendMessage: (args) => ipcRenderer.invoke("provider:send-message", args),
  cancelProvider: () => ipcRenderer.invoke("provider:cancel"),
  // ... all 57 commands

  // Events — one-to-one mapping
  on: (channel: string, callback: (...args: any[]) => void) => {
    const subscription = (_event: IpcRendererEvent, ...args: any[]) => callback(...args);
    ipcRenderer.on(channel, subscription);
    return () => ipcRenderer.removeListener(channel, subscription);
  },
});
```

### Event Mapping (16 events)

| Tauri Event | Electron Channel | Direction |
|---|---|---|
| `pointer://provider-start` | `provider:start` | main → renderer |
| `pointer://provider-chunk` | `provider:chunk` | main → renderer |
| `pointer://provider-done` | `provider:done` | main → renderer |
| `pointer://provider-error` | `provider:error` | main → renderer |
| `pointer://session-updated` | `session:updated` | main → renderer |
| `pointer://window-mode` | `window:mode` | main → renderer |
| `pointer://diagnostic` | `app:diagnostic` | main → renderer |
| `pointer://theme-change` | `settings:theme-change` | main → renderer |
| `pointer://selection-detected` | `accessibility:selection-detected` | main → renderer |
| `pointer://hotkey-triggered` | `accessibility:hotkey-triggered` | main → renderer |
| `pointer://suggestion-show` | `suggestion:show` | main → renderer |
| `pointer://edit-toast` | `suggestion:edit-toast` | main → renderer |
| `tool:approval-request` | `agent:approval-request` | main → renderer |
| `tool:approval-response` | `agent:approval-response` | main → renderer |
| `tool:activity` | `agent:tool-activity` | main → renderer |
| `cursor:position` | `accessibility:cursor-position` | main → renderer |

### Command Mapping (57 commands)

| # | Tauri Command | Electron Channel | Difficulty | File |
|---|---|---|---|---|
| 1 | `check_mtime` | `fs:check-mtime` | easy | apps/desktop/src/ipc-handlers.ts |
| 2 | `read_file` | `fs:read-file` | easy | apps/desktop/src/ipc-handlers.ts |
| 3 | `get_home_dir` | `fs:get-home-dir` | easy | apps/desktop/src/ipc-handlers.ts |
| 4 | `initialize_app` | `app:initialize` | easy | apps/desktop/src/ipc-handlers.ts |
| 5 | `redact_text` | `security:redact` | easy | packages/backend/src/security.ts |
| 6 | `start_session` | `session:start` | medium | packages/backend/src/session/index.ts |
| 7 | `replay_last_session` | `session:replay-last` | medium | packages/backend/src/session/index.ts |
| 8 | `list_sessions` | `session:list` | medium | packages/backend/src/session/index.ts |
| 9 | `clear_history` | `session:clear-history` | easy | packages/backend/src/session/index.ts |
| 10 | `capture_context` | `context:capture` | hard | packages/backend/src/context.ts |
| 11 | `capture_region` | `context:capture-region` | hard | packages/backend/src/context.ts |
| 12 | `capture_region_centered` | `context:capture-region-centered` | hard | packages/backend/src/context.ts |
| 13 | `get_cursor_position_cmd` | `context:get-cursor-position` | easy | packages/backend/src/context.ts |
| 14 | `get_diagnostics` | `app:diagnostics` | easy | apps/desktop/src/ipc-handlers.ts |
| 15 | `get_provider_status` | `provider:status` | easy | packages/backend/src/provider/index.ts |
| 16 | `set_provider` | `provider:set` | easy | packages/backend/src/provider/index.ts |
| 17 | `send_message` | `provider:send-message` | hard | packages/backend/src/provider/index.ts + runner.ts |
| 18 | `cancel_provider` | `provider:cancel` | easy | packages/backend/src/provider/index.ts |
| 19 | `get_settings` | `settings:get` | easy | packages/backend/src/settings.ts |
| 20 | `update_settings` | `settings:update` | easy | packages/backend/src/settings.ts |
| 21 | `approve_tool` | `agent:approve` | medium | packages/backend/src/agent/approval.ts |
| 22 | `deny_tool` | `agent:deny` | medium | packages/backend/src/agent/approval.ts |
| 23 | `get_credential_status` | `credentials:status` | easy | packages/backend/src/provider/credentials.ts |
| 24 | `is_keychain_available` | `credentials:is-keychain-available` | easy | packages/backend/src/provider/keychain.ts |
| 25 | `set_credential` | `credentials:set` | easy | packages/backend/src/provider/credentials.ts |
| 26 | `delete_credential` | `credentials:delete` | easy | packages/backend/src/provider/credentials.ts |
| 27 | `get_masked_credential` | `credentials:get-masked` | easy | packages/backend/src/provider/credentials.ts |
| 28 | `get_provider_models` | `provider:models` | easy | packages/backend/src/provider/index.ts |
| 29 | `set_model` | `provider:set-model` | easy | packages/backend/src/provider/index.ts |
| 30 | `ping_provider` | `provider:ping` | medium | packages/backend/src/provider/health.ts |
| 31 | `get_provider_health` | `provider:health` | medium | packages/backend/src/provider/health.ts |
| 32 | `speak_text` | `voice:speak` | easy | packages/backend/src/voice/tts.ts |
| 33 | `stop_speaking` | `voice:stop-speaking` | easy | packages/backend/src/voice/tts.ts |
| 34 | `is_speaking` | `voice:is-speaking` | easy | packages/backend/src/voice/tts.ts |
| 35 | `transcribe_audio` | `voice:transcribe` | medium | packages/backend/src/voice/transcribe.ts |
| 36 | `export_session_html` | `session:export-html` | easy | packages/backend/src/session/export.ts |
| 37 | `truncate_session` | `session:truncate` | easy | packages/backend/src/session/truncate.ts |
| 38 | `open_system_settings` | `system:open-settings` | easy | apps/desktop/src/ipc-handlers.ts |
| 39 | `set_window_position` | `window:set-position` | medium | packages/backend/src/window-manager.ts |
| 40 | `toggle_mini` | `window:toggle-mini` | medium | packages/backend/src/window-manager.ts |
| 41 | `get_screen_size_cmd` | `window:get-screen-size` | medium | packages/backend/src/window-manager.ts |
| 42 | `get_window_position` | `window:get-position` | medium | packages/backend/src/window-manager.ts |
| 43 | `focus_main_panel` | `window:focus-main` | medium | packages/backend/src/window-manager.ts |
| 44 | `save_window_state` | `window:save-state` | medium | packages/backend/src/window-manager.ts |
| 45 | `ensure_visible` | `window:ensure-visible` | medium | packages/backend/src/window-manager.ts |
| 46 | `get_window_visibility` | `window:get-visibility` | medium | packages/backend/src/window-manager.ts |
| 47 | `get_frontmost_pid` | `accessibility:frontmost-pid` | hard | packages/backend/src/accessibility/commands.ts |
| 48 | `get_selected_text_cmd` | `accessibility:selected-text` | hard | packages/backend/src/accessibility/commands.ts |
| 49 | `get_selection_bounds_cmd` | `accessibility:selection-bounds` | hard | packages/backend/src/accessibility/commands.ts |
| 50 | `replace_selected_text_cmd` | `accessibility:replace-text` | hard | packages/backend/src/accessibility/commands.ts |
| 51 | `check_accessibility_trusted` | `accessibility:check-trusted` | hard | packages/backend/src/accessibility/commands.ts |
| 52 | `start_accessibility_monitoring` | `accessibility:start-monitoring` | hard | packages/backend/src/accessibility/commands.ts |
| 53 | `stop_accessibility_monitoring` | `accessibility:stop-monitoring` | hard | packages/backend/src/accessibility/commands.ts |
| 54 | `handle_text_selection` | `suggestion:handle-selection` | hard | packages/backend/src/suggestion/commands.ts |
| 55 | `trigger_selection_via_clipboard` | `suggestion:trigger-clipboard` | hard | packages/backend/src/suggestion/commands.ts |
| 56 | `get_suggestion_data` | `suggestion:get-data` | hard | packages/backend/src/suggestion/commands.ts |
| 57 | `execute_suggestion` | `suggestion:execute` | hard | packages/backend/src/suggestion/commands.ts |

### Platform-Native Replacements

| Rust Crate | macOS — Electron/Node.js Replacement | Windows — Electron/Node.js Replacement | Linux — Electron/Node.js Replacement | Notes |
|---|---|---|---|---|
| `core-graphics` (CGEventTap, mouse) | `node-addon-api` C++ addon OR `osascript` + `robotjs` | `robotjs` npm package | `robotjs` npm package | Start with `robotjs` (cross-platform), replace with native addon in Phase 3 |
| `objc2` (AXUIElement) | `osascript` via `child_process.execSync()` | PowerShell `UIAutomationClient` COM | `dbus-send` / `gdbus` or `xdotool` | `tell application "System Events" to ...` |
| `arboard` (clipboard) | `navigator.clipboard` (renderer) OR `clipboardy` npm | `clipboardy` npm | `clipboardy` npm | Use `clipboardy` in main process for all platforms |
| `keyring` (Keychain) | `keytar` npm | `keytar` npm (Windows Credential Manager) | `keytar` npm (libsecret) | Same API pattern across platforms |
| `reqwest` (HTTP) | `node-fetch` or built-in `fetch` | `node-fetch` or built-in `fetch` | `node-fetch` or built-in `fetch` | Node 18+ has native `fetch` |
| `serde_json` | `JSON.parse/stringify` (built-in) | `JSON.parse/stringify` (built-in) | `JSON.parse/stringify` (built-in) | No equivalent needed |
| `tauri-plugin-global-shortcut` | `electron-global-shortcut` | `electron-global-shortcut` | `electron-global-shortcut` | Built into Electron |
| `tauri-plugin-updater` | `electron-updater` | `electron-updater` | `electron-updater` | Part of `electron-builder` |

---

# Phase 0: Monorepo Scaffold (Day 1) ✅ COMPLETE

## Goal
Set up pnpm workspaces + Turborepo structure before any Electron code is written.

## Checklist

### 0.1 Initialize monorepo

- [x] Activate Node 22: `fnm use 22` (must run before every `pnpm`/`npm`/`npx` command below)
- [x] Enable pnpm: `fnm use 22 && corepack enable pnpm && pnpm --version` (v11.3.0 installed)
- [x] Create `pnpm-workspace.yaml` with `packages: ["apps/*", "packages/*"]` + `onlyBuiltDependencies: [electron]`
- [x] Create root `package.json` with `"packageManager": "pnpm@11.3.0"` + Turborepo scripts
- [x] Install root deps: `fnm use 22 && pnpm add -Dw turbo typescript prettier`
- [x] Create `turbo.json` with `build`, `typecheck`, `lint`, `test`, `dev` pipelines
- [x] Create `tsconfig.base.json` with shared compiler options (target, module, strict, paths)
- [x] Root `eslint.config.js` updated — ignores `apps/` and `packages/` (each package has its own lint scope)

### 0.2 Scaffold packages

- [x] `packages/shared/` — `package.json` with `"name": "@pointer/shared"`, `"main": "./src/index.ts"`, `"types": "./src/index.ts"`
- [x] `packages/shared/src/` — create `index.ts`, `ipc-channels.ts` (**populated with all 57 channels**), `ipc-payloads.ts` (**populated**), `events.ts` (**all 16 events**), `models.ts` (types from state.ts)
- [x] `packages/backend/` — `package.json` with `"name": "@pointer/backend"`, depends on `"@pointer/shared": "workspace:*"`
- [x] `packages/backend/src/` — create `index.ts` (empty re-export)
- [x] `packages/renderer/` — `package.json` with `"name": "@pointer/renderer"`, depends on `"@pointer/shared": "workspace:*"`, `react`, `react-dom`, `vite`, `@vitejs/plugin-react` (framer-motion not in actual codebase, skipped)
- [x] `packages/renderer/` — copy `vite.config.ts` from root, adjust `root` and `outDir`
- [x] `packages/renderer/` — copy `index.html` from `src/index.html`
- [x] `apps/desktop/` — `package.json` with `"name": "@pointer/desktop"`, depends on `"@pointer/backend": "workspace:*"`, `"@pointer/shared": "workspace:*"`, `electron` as devDependency
- [x] `apps/desktop/` — stub `src/main.ts`, `src/preload.ts`, `src/ipc-handlers.ts`

### 0.3 Migrate existing frontend code into packages/renderer

- [x] Copy `src/panel/` → `packages/renderer/src/` (PanelApp, components/, styles.css, state.ts, usePointerEvents.ts)
- [x] Copy `src/main.tsx` → `packages/renderer/src/main.tsx`
- [x] Copy `src/index.html` → `packages/renderer/index.html`
- [x] Copy `src/electron-api.d.ts` → `packages/renderer/src/electron-api.d.ts`
- [x] Keep old `src/` around (Tauri still works) — only delete after Phase 3
- [x] Create `packages/renderer/vite.config.ts` with adjusted `root` (`.`) and `outDir` (`../../dist`)

### 0.4 Extract shared types to @pointer/shared

- [x] Move `AppState`, `SessionStatus`, `ContextInfo`, `Message`, `AppError`, `Action` from `state.ts` → `packages/shared/src/models.ts` (PendingApproval, ToolActivityEvent added later when backend implements them)
- [x] Move event channel constants to `packages/shared/src/events.ts` (all 16 events)
- [x] Move IPC channel constants to `packages/shared/src/ipc-channels.ts` (all 57 channels)
- [x] Move payload types (StartPayload, ChunkPayload, DonePayload, ErrorPayload) to `packages/shared/src/ipc-payloads.ts`
- [x] Update `packages/renderer/src/state.ts` to `import type { ... } from "@pointer/shared"`
- [x] Update `packages/renderer/src/panel/PanelApp.tsx` to `import type { ContextInfo, Message } from "@pointer/shared"`
- [x] Update `packages/renderer/src/panel/usePointerEvents.ts` to `import type { Action } from "@pointer/shared"`
- [x] Run `fnm use 22 && pnpm install` to link workspace packages
- [x] `fnm use 22 && pnpm turbo run typecheck` — 4 packages, 4 successful, 0 errors

### 0.5 Configure renderer build for Electron

- [x] `vite.config.ts`: set `base: "./"` (Electron loads from file://, relative paths)
- [x] `vite.config.ts`: set `build.outDir: "../../dist"` (so desktop app finds it)
- [x] Add `vite build` script to `packages/renderer/package.json` (`"build": "vite build"`)
- [x] Verify: `fnm use 22 && pnpm --filter @pointer/renderer build` produces `dist/index.html` (57 modules, 354ms)

### ✅ Phase 0 Verify Checks

- [x] `fnm use 22 && pnpm install` succeeds and links all workspace packages (5 projects)
- [x] `fnm use 22 && pnpm turbo run typecheck` passes with zero errors across all packages (4/4)
- [x] `fnm use 22 && pnpm --filter @pointer/renderer build` produces `dist/index.html`
- [x] `@pointer/renderer` can import types from `@pointer/shared` without errors (verified via typecheck)
- [x] `@pointer/backend` can import types from `@pointer/shared` without errors (verified via typecheck)
- [x] Old `fnm use 22 && npm run typecheck` still passes (Tauri code unchanged)
- [x] Old `fnm use 22 && npx vite build` still works (Tauri frontend unaffected)
- [x] `.phase` set to `PHASE=0 STATUS=complete`

---

# Phase 1: Scaffold + Core Shell (Week 1-2)

## Goal
Working Electron app that launches, shows the React panel, handles basic IPC, and restores sessions.
All code lives under `apps/desktop/` and `packages/backend/` in the monorepo.

## Checklist

### 1.1 Install Electron dependencies

- [ ] `fnm use 22 && pnpm --filter @pointer/desktop add electron electron-builder`
- [ ] `fnm use 22 && pnpm --filter @pointer/backend add electron-store keytar clipboardy robotjs`
- [ ] Update root `package.json` dev scripts:
  - [ ] `"dev": "turbo run dev"`
  - [ ] `"build": "turbo run build"`
  - [ ] Remove `@tauri-apps/api` and `@tauri-apps/cli` devDependencies
- [ ] Create `electron-builder.yml` (see below)
- [ ] Update `tsconfig.json` to include `apps/**/*.ts` and `packages/**/*.ts`

### 1.2 Create `apps/desktop/src/main.ts`

- [ ] `app.whenReady()` → create `BrowserWindow` for main panel
- [ ] Load `dist/index.html` (Vite build output) or `http://localhost:1420` (dev)
- [ ] Window config: `width: 440, height: 600, frame: false, transparent: true, alwaysOnTop: true, webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }`
- [ ] Register `globalShortcut.register('Alt+Space', handler)`
- [ ] Call `setupIpcHandlers()` from ipc-handlers.ts
- [ ] `app.on('window-all-closed', ...)` → quit on macOS too (we want background)
- [ ] `app.dock.hide()` — we manage our own windows

### 1.3 Create `apps/desktop/src/preload.ts`

- [ ] `contextBridge.exposeInMainWorld('electronAPI', { ... })`
- [ ] Expose ALL 57 commands via `ipcRenderer.invoke` wrappers
- [ ] Expose `on(channel, callback)` for all 16 events
- [ ] Expose `removeAllListeners(channel)` for cleanup
- [ ] Expose `getCurrentWindow()` → window ID for `close()` etc.

```ts
// apps/desktop/src/preload.ts (full interface contract)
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

  // ── System ──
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

  // ── Agent ──
  approveTool: () => ipcRenderer.invoke("agent:approve"),
  denyTool: () => ipcRenderer.invoke("agent:deny"),

  // ── Accessibility (AX) ──
  getFrontmostPid: () => ipcRenderer.invoke("accessibility:frontmost-pid"),
  getSelectedTextCmd: (pid: number) =>
    ipcRenderer.invoke("accessibility:selected-text", { pid }),
  getSelectionBoundsCmd: (pid: number) =>
    ipcRenderer.invoke("accessibility:selection-bounds", { pid }),
  replaceSelectedTextCmd: (pid: number, text: string) =>
    ipcRenderer.invoke("accessibility:replace-text", { pid, text }),
  checkAccessibilityTrusted: () => ipcRenderer.invoke("accessibility:check-trusted"),
  startAccessibilityMonitoring: () =>
    ipcRenderer.invoke("accessibility:start-monitoring"),
  stopAccessibilityMonitoring: () =>
    ipcRenderer.invoke("accessibility:stop-monitoring"),

  // ── Suggestion ──
  handleTextSelection: () => ipcRenderer.invoke("suggestion:handle-selection"),
  triggerSelectionViaClipboard: () =>
    ipcRenderer.invoke("suggestion:trigger-clipboard"),
  getSuggestionData: () => ipcRenderer.invoke("suggestion:get-data"),
  executeSuggestion: (args: {
    pid: number;
    promptTemplate: string;
    selectedText: string;
    isEditAction: boolean;
  }) => ipcRenderer.invoke("suggestion:execute", args),

  // ── Events (untyped subscribe/unsubscribe) ──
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
```

### 1.4 Create `apps/desktop/src/ipc-handlers.ts`

- [ ] `setupIpcHandlers(mainWindow: BrowserWindow)` function
- [ ] Register `ipcMain.handle()` for ALL 57 commands
- [ ] Use namespace prefix for every channel (e.g. `fs:check-mtime`, `session:start`, `provider:send-message`)
- [ ] Command handlers 1-3: `fs:check-mtime`, `fs:read-file`, `fs:get-home-dir`
- [ ] Command handler 4: `app:initialize` — init storage + settings, return `AppInit`
- [ ] Command handler 5: `security:redact`
- [ ] Command handler 38: `system:open-settings` — use `shell.openExternal()`
- [ ] Import and delegate to subsystem modules (provider, session, etc.)

### 1.5 Create `packages/backend/src/storage.ts` (port `src-tauri/src/storage.rs`)

- [ ] `StorageLayout` class with root at `~/.pointer`
- [ ] Methods: `root()`, `sessions()`, `sessionFile(id)`, `sessionIndex()`, `captures()`, `logs()`, `settings()`, `drawer()`
- [ ] `ensureDirs()` — create all subdirectories
- [ ] Types match the Rust origin

### 1.6 Create `packages/backend/src/settings.ts` (port `src-tauri/src/settings.rs`)

- [ ] `AppSettings` interface matching Rust struct
- [ ] `load()` / `save()` using `electron-store`
- [ ] Default values matching Rust defaults
- [ ] `Theme` enum: `dark`, `light`, `system`
- [ ] `DockMode` enum: `cursor`, `left`, `right`, `floating`
- [ ] `TriggerMode` enum: `hotkey`, `mouseWiggle`, `rightClickHold`, `any`
- [ ] `PrivacySettings` interface
- [ ] Migration from existing `~/.pointer/settings.json`

### 1.7 Create `packages/backend/src/paths.ts` (port `src-tauri/src/paths.rs`)

- [ ] `homeDir()` function
- [ ] `pointerRoot()` function → `~/.pointer`
- [ ] `isPointerOwnedPath(path)` — normalize + startsWith check

### 1.8 Create `packages/backend/src/security.ts` (port `src-tauri/src/security.rs`)

- [ ] `redactSensitive(text, patterns)` — substring replacement
- [ ] `redactContextText(text, patterns)` — privacy wrapper
- [ ] `isAllowedCommand(cmd)` — allowlist for CLI providers

### 1.9 Create `packages/backend/src/error.ts` (port `src-tauri/src/error.rs`)

- [ ] `AppError` class with `code`, `message`, `recoverable`, `suggestedActions`, `debug`
- [ ] Error codes matching Rust `codes` module

### 1.10 Wire up shared events

- [ ] Verify `packages/shared/src/events.ts` has all 16+ event name constants (created in Phase 0)
- [ ] Match the Rust constants exactly, translate snake_case → PascalCase

### 1.11 Create `packages/backend/src/accessibility/index.ts` (platform detection)

- [ ] `createAccessibilityProvider()` factory — reads `process.platform`
- [ ] On Darwin: return `MacOSAccessibilityProvider` (osascript-based)
- [ ] On Linux: return `LinuxAccessibilityProvider` (dbus-based)
- [ ] On Windows: return `WindowsAccessibilityProvider` (UIA-based)
- [ ] Port the `AccessibilityProvider` interface from `src-tauri/src/accessibility/mod.rs`
- [ ] Port `AccessibilityEvent`, `SelectionBounds` types
- [ ] Include mock provider for testing (port `src-tauri/src/accessibility/mock.rs`)

### 1.12 Port frontend: update imports in `packages/renderer/src/`

- [ ] `packages/renderer/src/lib/commands.ts`: Replace `invoke("open_system_settings")` with `window.electronAPI.openSystemSettings()`
- [ ] `packages/renderer/src/lib/commands.ts`: Replace `invoke("set_provider")` with `window.electronAPI.setProvider()`
- [ ] `packages/renderer/src/lib/commands.ts`: Replace `invoke("replay_last_session")` with `window.electronAPI.replayLastSession()`
- [ ] `packages/renderer/src/usePointerEvents.ts`: Replace `listen()` with `window.electronAPI.on()`
- [ ] `packages/renderer/src/PanelApp.tsx`: Replace `invoke()` calls with `window.electronAPI.*()`
- [ ] `packages/renderer/src/PanelApp.tsx`: Replace `invoke("toggle_mini")` with `window.electronAPI.toggleMini()`
- [ ] `packages/renderer/src/PanelApp.tsx`: Replace `invoke("send_message")` with `window.electronAPI.sendMessage()`
- [ ] `packages/renderer/src/PanelApp.tsx`: Replace `invoke("cancel_provider")` with `window.electronAPI.cancelProvider()`
- [ ] `packages/renderer/src/PanelApp.tsx`: Replace `invoke("replay_last_session")` at mount with `window.electronAPI.replayLastSession()`
- [ ] `packages/renderer/src/components/SetupWizard.tsx`: Replace `invoke()` + `getCurrentWindow()` with `window.electronAPI.*()`
- [ ] `packages/renderer/src/components/SuggestionPopup.tsx` (if it uses invoke): Replace with electronAPI
- [ ] `packages/renderer/src/components/EditToast.tsx` (if it uses invoke): Replace with electronAPI
- [ ] All hooks (`useClipboardContext`, `useProviderHealth`, `useTheme`, `useTTS`, `useVoiceInput`, `useCursorPosition`): Replace `invoke()` with `window.electronAPI.*()`
- [ ] Remove `import { invoke } from "@tauri-apps/api/core"` from all files
- [ ] Remove `import { listen } from "@tauri-apps/api/event"` from all files
- [ ] Remove `import { getCurrentWindow } from "@tauri-apps/api/window"` from all files

### 1.13 Add type declarations for `electronAPI`

- [ ] Create `packages/renderer/src/electron-api.d.ts` with full interface declarations
- [ ] Cover all 57 commands
- [ ] Cover all event listener methods
- [ ] Ensure TypeScript compiles with `tsc --noEmit`

### 1.14 Wire up session commands

- [ ] `session:start` — create session.json, save to `~/.pointer/sessions/`
- [ ] `session:replay-last` — read session index, load most recent
- [ ] `session:list` — read session index
- [ ] `session:clear-history` — delete session files
- [ ] `session:export-html` — render HTML
- [ ] `session:truncate` — truncate message array

### 1.15 Wire up settings commands

- [ ] `settings:get` — load from electron-store → return
- [ ] `settings:update` — merge partial settings, save, emit `settings:theme-change` if theme changed

### 1.16 Wire up credentials commands

- [ ] `credentials:is-keychain-available` — try keytar.getPassword
- [ ] `credentials:status` — check keytar + env vars
- [ ] `credentials:set` — keytar.setPassword
- [ ] `credentials:delete` — keytar.deletePassword
- [ ] `credentials:get-masked` — show first/last 4 chars

### 1.17 Wire up FS commands

- [ ] `fs:check-mtime` — stat + isPointerOwnedPath check
- [ ] `fs:read-file` — readFile + isPointerOwnedPath check
- [ ] `fs:get-home-dir` — process.env.HOME

### 1.18 Create `electron-builder.yml`

```yaml
appId: com.pointer.panel
productName: pointer-panel
copyright: "Copyright © $(date +%Y) Pointer"

directories:
  output: release
  buildResources: build

files:
  - dist/**/*
  - apps/**/*.js
  - packages/**/*.js
  - package.json
  - "!node_modules/**/*"

extraMetadata:
  main: apps/desktop/src/main.js

mac:
  target:
    - target: dmg
      arch: [arm64, x64]
  artifactName: pointer-panel-${version}-${arch}.${ext}
  icon: build/icon.icns
  entitlements: build/entitlements.mac.plist
  entitlementsInherit: build/entitlements.mac.plist
  category: public.app-category.utilities
  hardenedRuntime: true
  gatekeeperAssess: false
  extendInfo:
    NSAppleEventsUsageDescription: "Pointer uses Apple Events to communicate with other applications."
    NSMicrophoneUsageDescription: "Pointer uses the microphone for voice input."
  # Prevent dev-tools in production
  asar: true

dmg:
  sign: true
  artifactName: pointer-panel-${version}-${arch}.dmg
  title: "Pointer Panel ${version}"
  icon: build/icon.icns

win:
  target:
    - target: nsis
      arch: [x64, arm64]
  artifactName: pointer-panel-${version}-setup-${arch}.${ext}
  icon: build/icon.ico
  certificateFile: build/cert.pfx
  certificatePassword: ${WIN_CSC_KEY_PASSWORD}

nsis:
  oneClick: false
  allowToChangeInstallationDirectory: true

linux:
  target:
    - target: AppImage
      arch: [x64, arm64]
    - target: deb
      arch: [x64, arm64]
  artifactName: pointer-panel-${version}-${arch}.${ext}
  icon: build/icon.png
  category: Utility
  maintainer: pointer@pointer.dev

publish:
  provider: github
  owner: "${GITHUB_REPOSITORY_OWNER:-owner}"
  repo: "${GITHUB_REPOSITORY_NAME:-repo}"

afterSign: scripts/notarize.js

# For native addon (Phase 3):
# npmRebuild: false
# nodeGypRebuild: true
# includeSubNodeModules: true
```

- [ ] Copy `src-tauri/icons/icon.icns` → `build/icon.icns`
- [ ] Copy `src-tauri/icons/icon.ico` → `build/icon.ico`
- [ ] Copy `src-tauri/icons/icon.png` → `build/icon.png`
- [ ] Copy `src-tauri/build/entitlements.mac.plist` → `build/entitlements.mac.plist`
- [ ] Verify `files` glob captures the correct output paths

### 1.19 Create notarization script

- [ ] `scripts/notarize.js` — calls `@electron/notarize` CLI or `xcrun notarytool`
- [ ] Reads `APPLE_ID`, `APPLE_TEAM_ID`, `APPLE_APP_SPECIFIC_PASSWORD` from env

### ✅ Phase 1 Verify Checks

- [ ] `fnm use 22 && npm run typecheck` passes (no Tauri types, no Tauri imports)
- [ ] `fnm use 22 && npx vite build` produces `dist/index.html`
- [ ] `fnm use 22 && npx electron .` launches a transparent `alwaysOnTop` window at 440×600
- [ ] Alt+Space hotkey triggers `accessibility:hotkey-triggered` event
- [ ] Window shows the React panel with correct CSS (glassmorphism, dark theme)
- [ ] `app:initialize` returns correct `AppInit` with available providers
- [ ] `session:start` creates session file in `~/.pointer/sessions/`
- [ ] `session:replay-last` returns the most recent session
- [ ] `settings:get` returns default settings
- [ ] `settings:update` changes are persisted and emitted
- [ ] `credentials:set` + `credentials:get-masked` roundtrip via keytar
- [ ] `fs:read-file` only works for `~/.pointer/*` paths (security test)
- [ ] Closing the window hides it (does not quit)
- [ ] `toggle_mini` resizes to 180×48 and back to 440×600
- [ ] `app. Dock.hide()` is called (no dock icon)
- [ ] CSP header set to same policy as current tauri.conf.json

---

# Phase 2: Provider System + AI Chat (Week 3-4)

## Goal
Users can chat with AI providers (Opencode, Codex, ChatGPT, Claude, Gemini, OpenRouter) through the panel. Streaming responses, failover, cancellation.

## Checklist

### 2.1 Create `packages/backend/src/provider/index.ts`

- [ ] `Provider` interface with: `id`, `label`, `kind` (CLI | HTTP), `defaultModel`, `availableModels`, `buildCommand(prompt)`, `buildChatRequest(prompt, model, apiKey)`
- [ ] `ProviderInfo` type matching Rust struct
- [ ] `ProviderKind` enum: `cli`, `httpApi`
- [ ] `CredentialStatus` enum: `set`, `envVar`, `none`
- [ ] `detectProviders()` — check which binaries exist, which API keys are set
- [ ] `getAdapter(id)` — return provider instance by ID
- [ ] `resolveModel(providerId, providerModels)` — model from settings or default
- [ ] `ProviderState` class — active request tracking, cancel, clipboard polling
- [ ] CLI provider configs: opencode, codex
- [ ] API provider configs: chatgpt, claude, gemini, openrouter

### 2.2 Create CLI provider adapters

- [ ] `packages/backend/src/provider/opencode.ts` — `buildCommand(prompt)`, `defaultModel()`
- [ ] `packages/backend/src/provider/codex.ts` — `buildCommand(prompt)`, `defaultModel()`

### 2.3 Create HTTP provider adapters

- [ ] `packages/backend/src/provider/chatgpt.ts` — `buildChatRequest()`, `availableModels()`, streaming via `fetch` + SSE
- [ ] `packages/backend/src/provider/claude.ts` — `buildChatRequest()`, streaming support
- [ ] `packages/backend/src/provider/gemini.ts` — `buildChatRequest()`, streaming support
- [ ] `packages/backend/src/provider/openrouter.ts` — `buildChatRequest()`, streaming support

### 2.4 Create `packages/backend/src/provider/credentials.ts`

- [ ] `CredentialsStore` class
- [ ] `get(providerId)` → keytar.getPassword or env var
- [ ] `set(providerId, key)` → keytar.setPassword
- [ ] `delete(providerId)` → keytar.deletePassword
- [ ] `status(providerId)` → check keytar + env vars
- [ ] `maskedKey(providerId)` → first 4 + last 4 chars

### 2.5 Create `packages/backend/src/provider/keychain.ts`

- [ ] `isAvailable()` — try keytar.getPassword('test', 'test')
- [ ] Error handling for unavailable keychain

### 2.6 Create `packages/backend/src/provider/router.ts`

- [ ] `resolveProviderChain()` — ordered list of providers for failover
- [ ] `resolveStartIndex(chain, currentProvider)` — where to start in chain
- [ ] `hasFailover(chain, index)` — is there a next provider?
- [ ] `isAuthAppError(error)` — auth errors stop the chain

### 2.7 Create `packages/backend/src/provider/runner.ts` (port `src-tauri/src/provider/process.rs` + `runner.rs`)

- [ ] `runCliProvider(child, cancelFlag, timeout, onChunk)` — spawn + read stdout
- [ ] `runApiProvider(request, cancelFlag, timeout, onChunk)` — HTTP request + stream parsing
- [ ] Both support cancellation via `AbortController`
- [ ] Both emit chunk/done/error events

### 2.8 Create `packages/backend/src/provider/health.ts`

- [ ] `probeProviderHealth()` — check each provider's connectivity
- [ ] `pingProvider(providerId)` — quick reachability check
- [ ] `ProviderHealth` type

### 2.9 Create `packages/backend/src/session/index.ts` (port `src-tauri/src/session/mod.rs`)

- [ ] `Session` interface matching Rust struct
- [ ] `SessionSummary` interface
- [ ] `Message` interface with `role` (`"user" | "assistant" | "system"`), `content`, `timestamp`
- [ ] `CapturedContext` interface with all fields (activeApp, bundleId, cursorX/Y, selectedText, regionPath, source, capturedAt)
- [ ] `SessionStatus` enum: `"active" | "complete" | "error"`
- [ ] `CaptureMode` enum: `"text" | "region" | "clipboard"`
- [ ] `CaptureSource` enum: `"selection" | "clipboard" | "manual"`
- [ ] `saveSession(storage, session)` — write JSON to `sessions/{id}.json` + update index
- [ ] `loadSession(storage, id)` — read from file
- [ ] `loadLastSession(storage)` — read index, return most recent
- [ ] `listSessions(storage, limit)` — read index, sort by date, return first N
- [ ] `clearHistory(storage, scope)` — delete session files (scope: "all" or last N)
- [ ] `generateId()` — crypto.randomUUID()
- [ ] `nowSecs()` — Math.floor(Date.now() / 1000)
- [ ] `toSummary(session)` — create summary (id, mode, provider, status, msgCount, createdAt)

### 2.10 Create `packages/backend/src/context.ts` + `packages/backend/src/context/clipboard.ts` (port `src-tauri/src/context/mod.rs` + `clipboard.rs`)

- [ ] `CapturedContext` type
- [ ] `CaptureSource` enum (Selection, Clipboard, Manual)
- [ ] `captureContext(storage, mode)` — capture text/region/clipboard
- [ ] `captureRegion(storage, sound)` — `child_process.execSync('screencapture -i ...')` with optional `afplay /System/Library/Sounds/Photo.aiff` for sound
- [ ] `captureRegionCentered(storage, w, h)` — `screencapture` with `-R x,y,w,h` and center-at-cursor math
- [ ] `getMousePosition()` — `osascript -e 'tell application "System Events" to get position of mouse'` → parse x,y
- [ ] `CaptureMode` enum: text, region, clipboard
- [ ] `ClipboardPoller` class (port `src-tauri/src/context/clipboard.rs`):
  - [ ] Start/stop polling loop (500ms interval)
  - [ ] Compare current clipboard with last known
  - [ ] Emit `pointer://clipboard-changed` event on new content
  - [ ] Used by `ProviderState.startClipboardPolling()` during agent mode

- [ ] Wire up export: render HTML via template function (port `src-tauri/src/session/export.rs`)
- [ ] Wire up truncation: keep most recent N messages, remove oldest (port `src-tauri/src/session/truncate.rs`)

### 2.12 Create `packages/backend/src/prompt.ts` (port `src-tauri/src/prompt.rs`)

- [ ] `buildPrompt(session)` — mode-appropriate system prompt
- [ ] `buildTextPrompt(session)` — context header + selected text + history
- [ ] `buildRegionPrompt(session)` — screenshot path + disclaimer
- [ ] Truncation at every level (text, history, total)

### 2.13 Implement `provider:send-message` handler

- [ ] Load session, append user message, save
- [ ] Build prompt from session
- [ ] Resolve provider chain
- [ ] Try each provider with failover
- [ ] For CLI: `buildCommand()` → spawn → `runCliProvider()` → stream chunks via event
- [ ] For HTTP: `buildChatRequest()` → `runApiProvider()` → stream chunks via event
- [ ] On success: save response to session, emit `session:updated`, return text
- [ ] On error: try next provider, or return error

### 2.14 Implement `provider:cancel` handler

- [ ] `AbortController.abort()` on active request
- [ ] Clean up ProviderState

### 2.15 Wire up remaining provider commands

- [ ] `provider:status` — detectProviders()
- [ ] `provider:set` — update settings.activeProvider
- [ ] `provider:models` — get adapter, return models
- [ ] `provider:set-model` — update settings.providerModels
- [ ] `provider:ping` — health check for one provider
- [ ] `provider:health` — probeProviderHealth()

### ✅ Phase 2 Verify Checks

- [ ] All 6 providers are detected correctly (2 CLI + 4 API)
- [ ] `chatgpt` provider connects and streams response (requires API key)
- [ ] `opencode` CLI provider spawns and returns output
- [ ] Provider failover works: if primary fails, secondary is tried
- [ ] `provider:cancel` aborts a running request within 1 second
- [ ] Streaming chunks appear in the panel in real time
- [ ] Session is saved after each message exchange
- [ ] `session:list` returns all sessions
- [ ] `session:clear-history` removes all sessions
- [ ] `context:capture` with mode "text" returns selected text
- [ ] `context:capture` with mode "clipboard" returns clipboard content
- [ ] `context:capture-region` triggers macOS screenshot UI and saves file
- [ ] `credentials:set` stores to Keychain, `credentials:get-masked` shows masked
- [ ] Prompt building includes correct context header, selected text, and history
- [ ] Prompt truncation works for large contexts (>8000 chars)
- [ ] Redact patterns are applied to captured text and prompts

---

# Phase 3: Cross-Platform Native Features (Week 5-6)

## Goal
Full native integration across macOS, Windows, and Linux: accessibility APIs, mouse monitoring, global shortcuts, popup windows, voice.

## Checklist

### 3.1 Create `packages/backend/src/accessibility/index.ts`

- [ ] `AccessibilityProvider` interface: `frontmostPid()`, `selectedText(pid)`, `replaceSelectedText(pid, text)`, `selectionBounds(pid)`, `isTrusted()`, `isSecureField(pid)`, `startMonitoring(eventTx)`, `stopMonitoring()`
- [ ] `AccessibilityEvent` types: `SelectionChanged`, `MouseUp`, `MouseMoved`, `AppChanged`

### 3.2 Create `packages/backend/src/accessibility/commands.ts`

- [ ] `AccessibilityState` class with: `provider`, `running`, `eventChannel`
- [ ] Implementation uses `process.platform` to pick the right backend at runtime:
  - [ ] **macOS**: AX API via `osascript` (AXUIElement scripting):
    ```
    tell application "System Events"
      tell process pid <PID>
        set selected to value of attribute "AXSelectedText" of front window
      end tell
    end tell
    ```
  - [ ] **Windows**: UI Automation via `powershell -Command "Add-Type -AssemblyName UIAutomationClient..."` for text selection from active window
  - [ ] **Linux**: AT-SPI via `dbus-send` / `gdbus` or `xdotool` for text selection from active window
  - [ ] **All**: `AccessibilityProvider` interface is the same across platforms
  - [ ] **All**: Use `process.platform` to pick the right implementation at runtime
- [ ] `frontmostPid()` — platform-specific:
  - [ ] macOS: `osascript -e 'tell application "System Events" to get frontmost of every process whose frontmost is true'`
  - [ ] Windows: `powershell -Command "(Get-Process -Id (Get-DesktopWindow | ...)).Id"`
  - [ ] Linux: `xdotool getactivewindow getwindowpid`
- [ ] `selectedText(pid)` — delegates to platform-specific implementation
- [ ] `replaceSelectedText(pid, text)` — delegates to platform-specific implementation
- [ ] `selectionBounds(pid)` — delegates to platform-specific implementation, returns `SelectionBounds`
- [ ] `isTrusted()` — platform-specific accessibility permission check
- [ ] `isSecureField(pid)` — check for secure input fields
- [ ] `startMonitoring(handle)` — poll accessibility API every 300ms for selection changes, emit events
- [ ] `stopMonitoring()` — clear interval
- [ ] IPC handlers for commands 47-53

### 3.3 Create mouse monitor (cross-platform)

- [ ] **macOS**: CGEventTap via native C++ addon OR polling with `robotjs`
- [ ] **Windows**: `robotjs` npm package for cursor position + key/mouse events
- [ ] **Linux**: `robotjs` npm package for cursor position + key/mouse events
- [ ] Start with `robotjs` (cross-platform) for all OSes, add native addons later for performance
- [ ] `packages/backend/src/accessibility/macos.ts` — mouse monitoring via polling OR native addon
- [ ] Option A (start with polling): poll `getMousePosition()` at 30Hz, detect movements + right-click hold
- [ ] Option B (native, after Phase 3 works): C++ addon using CGEventTapCreate via `node-addon-api`
- [ ] Build config for native addon: `build/binding.gyp`:
  ```json
  {
    "targets": [{
      "target_name": "pointer_native",
      "sources": ["packages/backend/src/accessibility/native/mouse_monitor.mm"],
      "include_dirs": ["<!@(node -p \"require('node-addon-api').include\")"],
      "dependencies": ["<!(node -p \"require('node-addon-api').gyp\")"],
      "conditions": [["OS==\"mac\"", {
        "libraries": ["-framework ApplicationServices", "-framework CoreGraphics"]
      }]],
      "cflags!": ["-fno-exceptions"],
      "cflags_cc!": ["-fno-exceptions"],
      "xcode_settings": { "GCC_ENABLE_CPP_EXCEPTIONS": "YES", "CLANG_CXX_LIBRARY": "libc++" }
    }]
  }
  ```
- [ ] `packages/backend/src/accessibility/native/mouse_monitor.mm` — C++ CGEventTap + AX polling
- [ ] Check `process.platform === 'darwin'` before requiring native addon
- [ ] Coordinate with `accessibility:commands` for hotkey/selection detection

### 3.4 Implement `window-manager.ts` (port `src-tauri/src/window.rs`)

- [ ] `createMainWindow(options)` — transparent, alwaysOnTop, decorations: false
- [ ] `createSetupWindow()` — 360×420 setup wizard
- [ ] `createSuggestionPopup(response)` — positioned near cursor
- [ ] `createEditToast(message)` — small 200×36 toast
- [ ] `toggleMini()` — toggle between full and mini sizes (440×600 ↔ 180×48)
- [ ] `setWindowPosition(x, y)` — move + save to settings
- [ ] `getWindowPosition()` — return current position
- [ ] `getScreenSize()` — via `screen.getPrimaryDisplay()`
- [ ] `focusMainPanel()` — show + focus
- [ ] `ensureVisible()` — show if hidden, focus
- [ ] `getWindowVisibility()` — isVisible()
- [ ] `saveWindowState()` — persist position
- [ ] Dock position computation: `Cursor`, `Left`, `Right`, `Floating`
- [ ] Multi-monitor support: determine which monitor cursor is on, place panel there
- [ ] Save/restore window position across restarts

### 3.5 Create `packages/backend/src/suggestion/commands.ts` (port `src-tauri/src/suggestion/commands.rs`)

- [ ] `SuggestionState` class — cooldown, data store
- [ ] `handleTextSelection()` — read AX selected text, classify, return suggestions
- [ ] `triggerSelectionViaClipboard()` — Cmd+C → read clipboard → classify → show popup
- [ ] `getSuggestionData()` — return stored suggestion for popup
- [ ] `executeSuggestion()` — run provider with suggestion prompt, replace text or open panel
- [ ] Popup window creation/positioning near selection
- [ ] Toast window for edit confirmations

### 3.6 Create `packages/backend/src/suggestion/classifier.ts` (port `src-tauri/src/suggestion/classifier.rs`)

- [ ] `computeSuggestions(request, screenSize)` — classify selected text into suggestion categories
- [ ] `SuggestionRequest` interface: pid, selectedText, appName, selectionBounds (x,y,width,height)
- [ ] `SuggestionResponse` interface: suggestions[], selectedText, popupX, popupY
- [ ] Port all heuristic rules from Rust classifier:
  - [ ] Error messages → "Fix this error" + "Explain this error"
  - [ ] API keys / tokens → "Regenerate this key"
  - [ ] URLs → "Open in browser" + "Summarize link"
  - [ ] Code blocks → "Refactor this code" + "Explain this code" + "Add tests"
  - [ ] Logs / stack traces → "Analyze this log"
  - [ ] Email addresses → "Send email" + "Explain this email"
  - [ ] Tech jargon → "Explain this term"
  - [ ] General text → "Summarize" + "Explain" + "Translate" + "Improve writing"
- [ ] Popup position math: calculate `popupX`, `popupY` near selection but within screen bounds (same as Rust `compute_popup_position`)
- [ ] Suggestion limits: max 5 suggestions, text truncated to 200 chars in response

### 3.7 Create `packages/backend/src/voice/tts.ts` (port `src-tauri/src/voice/tts.rs`)

- [ ] `TtsPlayer` class — picks the right backend by `process.platform`:
  - [ ] **macOS**: `child_process.exec('say', [text])`
  - [ ] **Windows**: `child_process.exec('powershell -Command "Add-Type -AssemblyName System.Speech; (New-Object System.Speech.Synthesis.SpeechSynthesizer).Speak(\"' + text + '\')"')`
  - [ ] **Linux**: `child_process.exec('espeak', [text])` or `child_process.exec('spd-say', [text])`
- [ ] `speak(text)` — dispatches to platform-specific backend
- [ ] `stop()` — kill the speak process
- [ ] `isSpeaking()` — check if speak process is running

### 3.8 Create `packages/backend/src/voice/transcribe.ts` (port `src-tauri/src/voice/transcribe.rs`)

- [ ] `transcribeAudio(audioBase64)` — write temp file, run whisper CLI, or call OpenAI Whisper API
- [ ] Error handling for missing whisper binary

### 3.9 Create `packages/backend/src/agent/approval.ts` (port `src-tauri/src/agent/approval.rs`)

- [ ] `ApprovalState` class — pending tool request, respond()
- [ ] `pending()` — return current pending request
- [ ] `respond(approved)` — resolve promise
- [ ] IPC handlers: `agent:approve`, `agent:deny`

### 3.10 Create `packages/backend/src/agent/executor.ts` (port `src-tauri/src/agent/executor.rs`)

- [ ] `MiniExecutor` class — executes approved tool calls
- [ ] Tool definitions (port from Rust agent module):
  - [ ] `read_file(path)` — read file contents (restricted to pointer-owned paths)
  - [ ] `write_file(path, content)` — write to file (restricted)
  - [ ] `run_shell(command)` — execute shell command (sandboxed, timeout)
  - [ ] `browser_navigate(url)` — open URL in default browser
- [ ] `executeTool(toolCall)` — resolve tool by name, validate args, execute, return result
- [ ] Tool activity events emitted to renderer (`agent:tool-activity`)

### 3.11 Create `packages/backend/src/agent/index.ts` (port `src-tauri/src/agent/mod.rs`)

- [ ] `runAgentLoop(providerId, apiKey, model, prompt, cancelFlag, executor, onChunk, onToolActivity)`
- [ ] Agent-mode chat loop for ChatGPT, Claude, OpenRouter (providers with `supportsAgent: true`)
- [ ] Parse tool calls from model response (JSON format)
- [ ] Emit `agent:approval-request` for each tool that needs approval
- [ ] Handle approval/denial via IPC events
- [ ] Execute approved tools, feed results back into conversation
- [ ] Loop until model produces final text response (max 10 iterations, 120s timeout)
- [ ] Final text is streamed via `onChunk` callback

### 3.12 Port remaining frontend component invoke calls

- [ ] `packages/renderer/src/components/ApiKeyInput.tsx` — credentials IPC
- [ ] `packages/renderer/src/components/ProviderSelector.tsx` — provider IPC
- [ ] `packages/renderer/src/components/ModelPicker.tsx` — model IPC
- [ ] `packages/renderer/src/components/VoiceButton.tsx` — voice IPC
- [ ] `packages/renderer/src/components/FloatingBot.tsx` — if it uses invoke
- [ ] `packages/renderer/src/components/SuggestionPopup.tsx` — if not already done
- [ ] `packages/renderer/src/components/EditToast.tsx` — if not already done

### 3.13 Implement CSP in Electron

- [ ] `session.defaultSession.webRequest.onHeadersReceived`
- [ ] Set `Content-Security-Policy` matching current tauri.conf.json:
  ```
  default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: data: blob:; connect-src 'self' ipc: https://*.openai.com https://api.anthropic.com https://generativelanguage.googleapis.com https://openrouter.ai https://api.github.com https://github.com https://objects.githubusercontent.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'none'
  ```
- [ ] Strip `unsafe-eval` for production builds

### ✅ Phase 3 Verify Checks

- [ ] `fnm use 22 && npm run typecheck` passes (Electron + Vite types)
- [ ] `accessibility:frontmost-pid` returns a valid PID on all platforms
- [ ] `accessibility:selected-text` returns selected text from any app
- [ ] `accessibility:replace-text` replaces selected text in any app
- [ ] `accessibility:check-trusted` returns true after granting Accessibility permission
- [ ] Accessibility works on macOS (AX)
- [ ] Accessibility works on Windows (UIA)
- [ ] Accessibility works on Linux (AT-SPI)
- [ ] Mouse wiggle detection triggers hotkey event
- [ ] Right-click hold detection triggers hotkey event
- [ ] Selection monitoring emits `accessibility:selection-detected` on text selection change
- [ ] Suggestion popup appears near cursor on Option+Space
- [ ] Suggestion chips are clickable and execute actions
- [ ] Edit action replaces text and shows toast
- [ ] `voice:speak` plays audio via platform-native TTS
- [ ] `voice:stop-speaking` stops audio
- [ ] Voice TTS works on all three platforms
- [ ] `voice:transcribe` returns text from audio base64
- [ ] Mouse cursor position works on all platforms via robotjs
- [ ] Agent approval dialog appears when a tool requires approval
- [ ] `agent:approve` executes the tool
- [ ] `agent:deny` rejects the tool
- [ ] Window positions correctly on secondary monitors
- [ ] `toggleMini` resizes and repositions correctly
- [ ] Saved window position is restored on launch
- [ ] CSP blocks inline scripts (production)
- [ ] Dock mode positions panel correctly (left, right, cursor, floating)
- [ ] Cursor position is broadcast at ~30Hz to renderer

---

# Phase 4: Polish + Build + CI (Week 7-8)

## Goal
Production-ready Electron app with auto-update, code signing, notarization, full CI pipeline.

## Checklist

### 4.1 Production build configuration

- [ ] `electron-builder.yml` finalized with all targets
- [ ] `pre` build script runs `fnm use 22 && npm run panel:build` (vite)
- [ ] Build output goes to `release/` directory
- [ ] DMG volume icon and background
- [ ] App icon set (icns, ico, png — copy from existing `src-tauri/icons/`)

### 4.2 Code signing + Notarization

- [ ] `scripts/notarize.js` — full notarization via `@electron/notarize` or `xcrun notarytool`
- [ ] Entitlements file copied from `src-tauri/build/entitlements.mac.plist`
- [ ] Hardened runtime enabled
- [ ] Signing identity from env `APPLE_SIGNING_IDENTITY`
- [ ] Staple notarization ticket

### 4.3 Auto-update

- [ ] `electron-updater` integration in `main.ts`
- [ ] `autoUpdater.checkForUpdatesAndNotify()` on startup
- [ ] Configure `publish` in `electron-builder.yml` for GitHub Releases
- [ ] Update manifest format for electron-updater
- [ ] Update download progress events

### 4.4 Remove Tauri artifacts

- [ ] Delete `src-tauri/` directory
- [ ] Remove `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`
- [ ] Remove `tauri.conf.json`
- [ ] Remove `src-tauri/build/`, `src-tauri/gen/`, `src-tauri/icons/`
- [ ] Remove Rust test commands from `package.json`
- [ ] Update `package.json` scripts:
  ```json
  {
    "dev": "turbo run dev",
    "build": "turbo run build",
    "typecheck": "turbo run typecheck",
    "lint": "turbo run lint",
    "test": "turbo run test",
    "test:watch": "vitest"
  }
  ```
- [ ] Remove `@tauri-apps/api` and `@tauri-apps/cli` from devDependencies (run `fnm use 22 && pnpm uninstall @tauri-apps/api @tauri-apps/cli`)
- [ ] Add dev dependencies: `fnm use 22 && pnpm add -Dw turbo typescript prettier`
- [ ] Update `tsconfig.base.json`: `"include": ["apps/**/*.ts", "packages/**/*.ts", "packages/**/*.tsx"]`

### 4.5 Update project docs

- [ ] Update `CHANGELOG.md` with migration notes
- [ ] Rewrite `README.md` build instructions:
  ```markdown
  ## Prerequisites
  fnm use 22        # Activate Node.js 22 (required before every command)

  ## Development
  fnm use 22 && npm install
  fnm use 22 && npm run dev        # Starts Vite + Electron concurrently

  ## Build
  fnm use 22 && npm run build      # Builds for current platform (dmg/exe/AppImage)

  ## Test
  fnm use 22 && npm test           # vitest (unit + integration)
  fnm use 22 && npm run typecheck  # TypeScript type checking
  fnm use 22 && npm run lint       # ESLint
  ```
- [ ] Update `.gitignore` — remove Rust/Tauri entries (`src-tauri/target/`, `*.rs.bk`), add `release/`, `dist-electron/`

### 4.6 Create test suite for Electron

- [ ] Unit tests for all subsystem modules (vitest, same as current)
- [ ] `packages/backend/src/storage.test.ts` — StorageLayout
- [ ] `packages/backend/src/settings.test.ts` — AppSettings load/save/roundtrip
- [ ] `packages/backend/src/security.test.ts` — redaction, allowed commands
- [ ] `packages/backend/src/error.test.ts` — AppError builder
- [ ] `packages/backend/src/provider/index.test.ts` — provider detection, adapter lookup
- [ ] `packages/backend/src/session/index.test.ts` — session CRUD
- [ ] `packages/backend/src/session/truncate.test.ts` — truncation logic
- [ ] `packages/backend/src/prompt.test.ts` — prompt building
- [ ] `packages/backend/src/paths.test.ts` — path normalization
- [ ] `packages/backend/src/window-manager.test.ts` — position computation (pure functions)
- [ ] `packages/backend/src/suggestion/classifier.test.ts` — suggestion computation
- [ ] Integration test: full send_message flow with mock provider
- [ ] `packages/renderer/src/state.test.ts` — reducer tests (already exists, verify it still passes)

### 4.7 Create `.github/workflows/release-electron.yml`

```yaml
name: Release Electron

on:
  push:
    tags: ["v*"]

permissions:
  contents: write

jobs:
  build:
    strategy:
      matrix:
        include:
          - os: macos-latest
            arch: arm64
            platform: mac
          - os: macos-13
            arch: x64
            platform: mac
          - os: windows-latest
            arch: x64
            platform: win
          - os: ubuntu-latest
            arch: x64
            platform: linux

    runs-on: ${{ matrix.os }}

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "npm"

      - name: Install npm dependencies
        run: npm ci

      - name: Build frontend
        run: npx vite build

      # ── macOS: Import Apple signing cert ──
      - name: Import Apple Developer ID certificate
        if: matrix.platform == 'mac'
        env:
          APPLE_CERT_BASE64: ${{ secrets.APPLE_DEVELOPER_ID_CERT_B64 }}
          APPLE_CERT_PASSWORD: ${{ secrets.APPLE_CERT_PASSWORD }}
        run: |
          echo "$APPLE_CERT_BASE64" | base64 --decode > /tmp/cert.p12
          security create-keychain -p temp temp.keychain
          security default-keychain -s temp.keychain
          security unlock-keychain -p temp temp.keychain
          security import /tmp/cert.p12 -k temp.keychain \
            -P "$APPLE_CERT_PASSWORD" -T /usr/bin/codesign
          security set-key-partition-list \
            -S apple-tool:,apple:,codesign: -s -k temp temp.keychain
          rm /tmp/cert.p12

      # ── Windows: Import code signing cert ──
      - name: Import Windows code signing certificate
        if: matrix.platform == 'win'
        env:
          WIN_CSC_LINK: ${{ secrets.WIN_CSC_LINK }}
          WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}
        run: |
          # Certificate is imported automatically by electron-builder
          # via WIN_CSC_LINK and WIN_CSC_KEY_PASSWORD env vars
          echo "Windows cert configured via environment variables"

      # ── Linux: No code signing ──

      # ── Build Electron app (arch inferred from runner) ──
      - name: Build Electron app
        env:
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
          APPLE_APP_SPECIFIC_PASSWORD: ${{ secrets.APPLE_APP_SPECIFIC_PASSWORD }}
          WIN_CSC_KEY_PASSWORD: ${{ secrets.WIN_CSC_KEY_PASSWORD }}
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        run: npx electron-builder --config electron-builder.yml --publish never

      # ── Upload artifact ──
      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: pointer-panel-${{ matrix.platform }}-${{ matrix.arch }}
          path: release/pointer-panel-*/*
          if-no-files-found: error

  create-release:
    needs: build
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Download all artifacts
        uses: actions/download-artifact@v4

      - name: Create Release
        uses: softprops/action-gh-release@v2
        with:
          name: "Pointer Panel ${{ github.ref_name }}"
          body_path: CHANGELOG.md
          files: |
            pointer-panel-*/*.{dmg,exe,AppImage,deb}
          fail_on_unmatched_files: true
          draft: false
          prerelease: false
          generate_release_notes: true
```

### 4.8 Create PR Checks workflow

```yaml
name: PR Checks

on:
  pull_request:
    branches: [main]

jobs:
  lint-typecheck-test:
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "npm"
      - name: Install deps
        run: npm ci
      - name: Typecheck
        run: npx tsc --noEmit
      - name: Lint
        run: npm run lint
      - name: Test
        run: npm test
      - name: Build
        run: npx vite build
```

### ✅ Phase 4 Verify Checks

- [ ] `fnm use 22 && npx electron-builder` produces a signed DMG (arm64)
- [ ] `fnm use 22 && npx electron-builder` produces a signed DMG (x64)
- [ ] `fnm use 22 && npx electron-builder` produces a signed NSIS installer (x64)
- [ ] `fnm use 22 && npx electron-builder` produces an AppImage and deb (x64)
- [ ] DMG installs and launches correctly
- [ ] Gatekeeper accepts the app (notarization passes)
- [ ] Windows installer launches correctly
- [ ] Linux AppImage runs correctly
- [ ] `autoUpdater.checkForUpdatesAndNotify()` fires on new release
- [ ] New version is downloaded and installs correctly
- [ ] `src-tauri/` directory is fully removed
- [ ] All package.json scripts work without Tauri
- [ ] `fnm use 22 && npm run typecheck` passes with 0 errors
- [ ] `fnm use 22 && npm test` passes all unit tests
- [ ] `fnm use 22 && npm run lint` passes with 0 errors
- [ ] `fnm use 22 && npx vite build` succeeds (frontend build)
- [ ] CI release workflow produces all platform artifacts (macOS arm64/x64, Windows x64, Linux x64)
- [ ] CI PR checks workflow passes on every PR across all three platforms
- [ ] CHANGELOG updated with migration notes
- [ ] README.md updated with Electron build instructions
- [ ] `.gitignore` updated (remove Rust/Tauri entries, add electron out)

---

# Risk Assessment

| Risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| AX API via `osascript` is slow | Medium | Medium | Start with `osascript` for correctness, replace with native `node-addon-api` addon in Phase 3 |
| Keychain access via `keytar` breaks on newer macOS | Medium | Low | Test on macOS 15 (Sequoia); fallback to encrypted file |
| Electron memory footprint > Tauri | Low | High | Acceptable — Pointer is an always-on helper, not a gaming app |
| `electron-builder` signing fails in CI | High | Medium | Test sign/notarize flow early in Phase 1 before full build |
| CSP blocks `unsafe-eval` breaks framer-motion | Medium | Low | framer-motion doesn't need eval; test thoroughly |
| Window positioning differs from Tauri on multi-monitor | Medium | Medium | Port position math as pure TS functions, reuse same test cases |
| Clipboard polling race with provider | Low | Medium | Same logic as Rust — debounce and cooldown flags |
| Linux AT-SPI via dbus unreliable on some WMs | Medium | Medium | Fallback to xdotool or clipboard-only mode |
| Windows UIA permissions require admin | Low | Low | UIA works without admin for basic access |
| robotjs build failures on some Linux distros | Medium | Medium | Prebuilt binaries, fallback to xdotool/xdotool CLI |

## File Count Summary

| Area | Rust (current) | Electron (target) |
|---|---|---|
| App entry | `main.rs` + `lib.rs` | `apps/desktop/src/main.ts` + `apps/desktop/src/preload.ts` |
| IPC handlers | `commands.rs` | `apps/desktop/src/ipc-handlers.ts` |
| Provider system | 14 files | 12 files (`packages/backend/src/provider/`) |
| Accessibility | 6 files | 6 files (`packages/backend/src/accessibility/`) |
| Session | 3 files | 3 files (`packages/backend/src/session/`) |
| Suggestion | 3 files | 4 files (`packages/backend/src/suggestion/`) |
| Agent | 3 files | 3 files (`packages/backend/src/agent/`) |
| Voice | 3 files | 2 files (`packages/backend/src/voice/`) |
| Support (settings, storage, etc.) | 5 files | 5 files (`packages/backend/src/`) |
| Frontend (unchanged) | 27+ components | 27+ components (`packages/renderer/src/`) |
| **Total** | **~60+ Rust source files** | **~37 TypeScript files** |

## Timeline Estimate

| Phase | Duration | Dependencies |
|---|---|---|
| Phase 1: Scaffold + Core Shell | 2 weeks | None — greenfield |
| Phase 2: Provider System + AI Chat | 2 weeks | Phase 1 (IPC bridge) |
| Phase 3: Cross-Platform Native Features | 2 weeks | Phase 2 (provider works) |
| Phase 4: Polish + Build + CI | 2 weeks | Phase 3 (all features work) |
| **Total** | **8 weeks** | |

## What NOT to Port

Some Rust patterns are superseded by better Electron-native approaches:

| Rust Feature | Why Skip | Electron Approach |
|---|---|---|
| `tauri::Manager` / `tauri::State` | Tauri-specific managed state | Plain JS objects/classes with `module.exports` |
| `tauri::Emitter` trait | Tauri-specific event bus | `webContents.send()` / `ipcMain` |
| `tauri_plugin_global_shortcut` | Tauri plugin | Electron `globalShortcut` (built-in) |
| `tauri_plugin_updater` | Tauri plugin | `electron-updater` |
| `tarui::WebviewWindowBuilder` | Tauri window API | `BrowserWindow({ ... })` |
| `serde` / `serde_json` derive macros | Rust serialization | `JSON.parse/stringify` (built-in) or `zod` |
| `crate::context::macos::screencapture` with `core-graphics` | Heavy CG API | `child_process.execSync('screencapture')` |
| `crate::context::clipboard::ClipboardPoller` as Rust loop | Thread management | `setInterval` in main process |
| `crate::context::capture_region` via `core-graphics` | CGImage API | `screencapture -i -R x,y,w,h path` CLI |
| `arboard` crate (clipboard) | Rust-specific clipboard | `clipboardy` npm (main) or `navigator.clipboard` (renderer) |
| `rxRust::channel` for event streams | Rust channels | Node.js `EventEmitter` or RxJS |
| Rust `#[cfg(test)]` modules | Rust test framework | vitest `describe/it` blocks |

## Migration Strategy

1. **Incremental**: Build Electron alongside Tauri during Phase 1-2. Both can coexist in the repo — the Tauri build still works, Electron is parallel.
2. **Feature parity gate**: Only remove `src-tauri/` in Phase 4 after all 57 commands, 16 events, and all features are confirmed working in Electron.
3. **Same frontend**: The `src/panel/` directory is copied as-is. Only Tauri import paths change. No component logic, state management, or styles are modified.
4. **Same test suite**: All existing vitest tests in `src/` continue to work. New tests are added for Electron modules.
