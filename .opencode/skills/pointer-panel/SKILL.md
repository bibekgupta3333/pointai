---
name: pointer-panel
description: Pointer Panel app development — Migrating from Tauri v2 + Rust to Electron + TypeScript monorepo. Use when asked to "work on pointer", "fix the panel", "build pointer", "add to the panel app", "pointer hotkey", "pointer window", "pointer suggestion", "pointer clipboard", "pointer bot", "pointer tauri", "pointer electron", "monorepo", "turbo", "pnpm", "cross-platform", or any task touching src-tauri/, src/panel/, apps/desktop/, packages/backend/, packages/renderer/, packages/shared/, or docs/migration-tauri-to-electron.md.
---

# Pointer Panel

Cursor-aware desktop AI operator — migrating from Tauri v2 to Electron monorepo. Features a floating bot, chat panel, and suggestion popup. Full cross-platform support (macOS + Windows + Linux).

> **Migration**: `docs/migration-tauri-to-electron.md` — 1568-line plan covering all 57 commands, 16 events, 4 managed states.
> **f n m requirement**: `fnm use 22` before every `pnpm`/`npm`/`npx` command.

## Project-wide Conventions

These apply to every task in this project regardless of which package or phase you're working in.

### Monorepo structure (pnpm + Turborepo)

```
apps/desktop/            — Electron shell (main.ts, preload.ts, ipc-handlers.ts)
packages/backend/        — Ported Rust logic (storage, settings, security, accessibility, provider, session, etc.)
packages/renderer/       — React frontend (copied from src/panel/, unchanged logic)
packages/shared/         — Single source of truth for IPC (channels, events, payloads, types)
src/                     — Current Tauri frontend (STABLE, untouched through Phase 3)
src-tauri/               — Current Rust backend (STABLE, will be DELETED in Phase 4)
```

### Package dependency graph

```
packages/shared     ← zero deps — pure types + constants
    ↑       ↑
packages/backend   ← depends on @pointer/shared
packages/renderer  ← depends on @pointer/shared
    ↑
apps/desktop       ← depends on @pointer/backend + @pointer/shared
```

### Build system

```bash
fnm use 22                     # REQUIRED before any command
pnpm install                   # Install all workspace deps
pnpm turbo run typecheck       # Type-check all packages
pnpm turbo run build           # Build all packages in dependency order
pnpm --filter @pointer/renderer dev    # Vite dev server for frontend
pnpm --filter @pointer/desktop dev     # Electron dev
pnpm --filter @pointer/backend test    # Test backend only
pnpm --filter @pointer/renderer build  # Build frontend only
```

### Two-track migration rule

**Never break the Tauri build.** Through Phase 3, both `src-tauri/` (Tauri) and `packages/`/`apps/` (Electron) coexist. Before any change:
1. `fnm use 22 && npm run typecheck` — must pass (Tauri frontend types)
2. `fnm use 22 && npx vite build` — must pass (Tauri frontend build)
3. `cd src-tauri && cargo build` — must pass (Tauri Rust backend)

Only delete `src-tauri/` in Phase 4 after all 57 commands and 16 events are verified on Electron.

### IPC pattern (shared → backend → renderer)

All IPC channel names, event names, and payload types are defined once in `@pointer/shared`:

```
packages/shared/src/ipc-channels.ts  — All 57 channel name constants (e.g. "fs:check-mtime")
packages/shared/src/events.ts        — All 16 event name constants (e.g. "accessibility:hotkey-triggered")
packages/shared/src/ipc-payloads.ts  — All request/response type definitions
packages/shared/src/models.ts        — Shared domain types (AppState, Message, ContextInfo, etc.)
```

Both `packages/backend` (Electron main process) and `packages/renderer` (frontend) import from `@pointer/shared`. This catches IPC mismatches at compile time — if a channel name changes in `shared`, both sides fail to compile until updated.

Frontend consumption (after migration):
```typescript
import { IPC_CHANNELS } from "@pointer/shared"
window.electronAPI.invoke(IPC_CHANNELS.STORAGE_GET, { key: "settings" })
```

### Cross-platform matrix

| Feature | macOS | Windows | Linux |
|---|---|---|---|
| Accessibility | AX API via `osascript` | UIA via PowerShell COM | AT-SPI via `dbus-send`/`gdbus` |
| Mouse position | `robotjs` | `robotjs` | `robotjs` |
| Credentials | Keychain via `keytar` | Credential Manager via `keytar` | Secret Service via `keytar` |
| TTS | `say` CLI | SAPI via PowerShell | `espeak` / `spd-say` |
| Window | `BrowserWindow` (Electron) | `BrowserWindow` (Electron) | `BrowserWindow` (Electron) |
| File paths | `~/.pointer/` | `%APPDATA%/pointer/` | `~/.config/pointer/` |

Always use `process.platform` branching in the backend. Avoid OS-specific compile-time flags — same binary ships to all platforms.

## Architecture

### Current (Tauri v2 — stable)
```
macOS AX API  →  Rust Backend (src-tauri/src/)  →  React Frontend (src/panel/)
```

### Target (Electron monorepo — build alongside)
```
Cross-platform AX/UIA/AT-SPI  →  packages/backend/  →  apps/desktop/
                                       ↕
                              packages/renderer/
                                       ↕
                              packages/shared/ (IPC source of truth)
```

| Layer | Current Path | Target Path |
|-------|-------------|-------------|
| Backend | `src-tauri/src/` | `packages/backend/` |
| Frontend | `src/panel/` | `packages/renderer/` |
| IPC types | (scattered) | `packages/shared/` |
| Shell | (Tauri runtime) | `apps/desktop/` |

## Key Files

### Current Rust Backend (`src-tauri/src/`)

| File | Purpose | Electron Port |
|------|---------|---------------|
| `lib.rs` | App entry: `run()`, `setup()` | `apps/desktop/src/main.ts` |
| `window.rs` | Window creation, positioning, `toggle_mini` | `packages/backend/src/window-manager.ts` |
| `accessibility/macos.rs` | AX API bindings | `packages/backend/src/accessibility/macos.ts` |
| `accessibility/commands.rs` | Accessibility state machine | `packages/backend/src/accessibility/index.ts` |
| `suggestion/mod.rs` | Suggestion computation | `packages/backend/src/suggestion/` |
| `suggestion/commands.rs` | Popup window management | `packages/backend/src/suggestion/index.ts` |
| `commands.rs` | Utility IPC handlers | `apps/desktop/src/ipc-handlers.ts` |
| `storage.rs` | Storage layout | `packages/backend/src/storage.ts` |
| `settings.rs` | App settings | `packages/backend/src/settings.ts` |
| `security.rs` | Path validation, redaction | `packages/backend/src/security.ts` |
| `error.rs` | AppError | `packages/backend/src/error.ts` |
| `provider/*.rs` | LLM provider adapters (6) | `packages/backend/src/provider/` |
| `session/*.rs` | Session CRUD | `packages/backend/src/session/` |
| `context/*.rs` | Context capture | `packages/backend/src/context.ts` |
| `agent/*.rs` | Tool executor + approval | `packages/backend/src/agent/` |
| `voice/*.rs` | TTS + transcription | `packages/backend/src/voice/` |
| `events.rs` | Event name constants | `packages/shared/src/events.ts` |

### React Frontend (`src/panel/` → `packages/renderer/`)

| File | Purpose |
|------|---------|
| `PanelApp.tsx` | Main component: routes by `?mode=` param |
| `FloatingBot.tsx` | 36px floating intercom bubble, clipboard status polling |
| `SuggestionPopup.tsx` | Fetches data on mount, renders suggestions + actions |
| `SetupWizard.tsx` | Accessibility permission setup flow |
| `EditToast.tsx` | Success toast after suggestion applied |
| `state.ts` | React reducer: `INITIAL_STATE`, `reducer`, types |
| `usePointerEvents.ts` | Tauri event listeners (will port to `window.electronAPI.on()`) |
| `styles.css` | All panel styles including glass effects |
| `components/` | 22 components (AgentTurnCard, Composer, MessageList, etc.) |
| `hooks/` | 6 custom hooks (useClipboardContext, useTheme, useTTS, etc.) |
| `lib/commands.ts` | Tauri invoke wrappers (will port to `window.electronAPI`) |

**Frontend stays unchanged** through migration. Only `invoke()` → `window.electronAPI.*()` and `listen()` → `window.electronAPI.on()` change. Zero component logic, state, or style changes.

## Window Modes

The same `index.html` renders different components based on `?mode=` query param:

| Mode | URL | Component | Window |
|------|-----|-----------|--------|
| (default) | `index.html` | `PanelApp` | Main panel (440×600) |
| `bot` | `index.html?mode=bot` | `FloatingBot` | Bot (44×44) |
| `suggestion` | `index.html?mode=suggestion` | `SuggestionPopup` | Popup (360×auto) |
| `setup` | `index.html?mode=setup` | `SetupWizard` | Setup (360×420) |
| `toast` | `index.html?mode=toast` | `EditToast` | Toast |

## Hotkey Flow (Option+Space)

1. User presses Option+Space → global shortcut fires
2. Handler calls `handle_hotkey_trigger()` in backend
3. Reads frontmost app PID, checks for secure fields
4. Reads selected text via Cmd+C simulation
5. Falls back to AX API `selected_text(pid)` if clipboard fails
6. Computes suggestions
7. Shows suggestion popup at computed cursor position
8. Popup retrieves stored data (one-shot, poll-based)

## Build & Run Commands

### Current (Tauri — stable)
```bash
fnm use 22
npm run panel:dev          # Start dev with hot reload
npm run panel:dev:fast     # Skip cache cleaning
npm run panel:dev:log      # Start with log file
npm run panel:clean        # Clear all caches
npm run panel:build        # Build frontend only
npm run lint:rs            # Rust linting
npm run typecheck          # TypeScript checks
```

### Target (Electron monorepo — parallel)
```bash
fnm use 22
pnpm turbo run dev         # Dev all packages
pnpm turbo run build       # Build all packages
pnpm turbo run typecheck   # Type-check all packages
pnpm turbo run test        # Test all packages
pnpm --filter @pointer/renderer dev  # Vite dev only
```

### Phase tracking

Check current phase with `cat .phase` (format: `PHASE=N STATUS=status`).
- Phase 0: Monorepo scaffold
- Phase 1: Electron shell + core IPC
- Phase 2: Provider system + AI chat
- Phase 3: Cross-platform native features
- Phase 4: Production build + CI/CD + delete Tauri

## Debugging Common Issues

### Windows not appearing
1. Check logs for window creation confirmation
2. Delete `~/.pointer/settings.json` and restart (stale position data)
3. Verify Vite dev server: `curl -s http://localhost:1420/index.html`
4. If transparent windows are invisible, React app may have crashed

### Hotkey not firing
1. Verify macOS Accessibility permission: System Settings → Privacy → Accessibility
2. Check logs for hotkey registration
3. Option+Space may conflict with Alfred, Raycast, Spotlight

### Build failures
1. `fnm use 22 && npm run panel:clean`
2. Tauri: `cd src-tauri && cargo build -p pointer-panel`
3. Electron: `pnpm turbo run build --filter=@pointer/desktop`
4. Frontend: `npx vite build`

## Storage Layout

```
~/.pointer/
  settings.json     — window positions, mini_mode, dock, theme
  drawer/           — agent output (last-result.json, drawer.html)
  sessions/         — conversation sessions (index.json, {id}.json)
  captures/         — screen captures
  logs/             — debug logs (pointer.log)
```

## CSP / Security

Current (Tauri):
```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' asset: data:; connect-src 'self' ipc:
```

Target (Electron): Set via `session.defaultSession.webRequest.onHeadersReceived` in `main.ts`. Strips `unsafe-eval` for production builds. Same policy otherwise.

`macOSPrivateApi: true` equivalent: `entitlements.mac.plist` with `com.apple.security.cs.allow-jit`, `com.apple.security.cs.allow-unsigned-executable-memory`.

## Key Constants

| Constant | Value | Current Location | Target Location |
|----------|-------|-----------------|-----------------|
| `PANEL_WIDTH` | 440px | `window.rs` | `packages/backend/src/window-manager.ts` |
| `PANEL_HEIGHT` | 600px | `window.rs` | `packages/backend/src/window-manager.ts` |
| `BOT_SIZE` | 44px | `window.rs` | `packages/backend/src/window-manager.ts` |
| `POPUP_W` | 360px | `suggestion/commands.rs` | `packages/backend/src/suggestion/index.ts` |
| `POPUP_H_INIT` | 160px | `suggestion/commands.rs` | `packages/backend/src/suggestion/index.ts` |
| `Vite port` | 1420 | `vite.config.ts` | `packages/renderer/vite.config.ts` |
| `Polling interval` | 300ms | `accessibility/commands.rs` | `packages/backend/src/accessibility/index.ts` |
