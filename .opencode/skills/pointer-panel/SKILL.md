---
name: pointer-panel
description: Pointer Panel app development — Tauri v2 + React + macOS Accessibility. Use when asked to "work on pointer", "fix the panel", "build pointer", "add to the panel app", "pointer hotkey", "pointer window", "pointer suggestion", "pointer clipboard", "pointer bot", "pointer tauri", or any task touching src-tauri/ or src/panel/.
---

# Pointer Panel

Cursor-aware desktop AI operator — a Tauri v2 app with a floating bot, chat panel, and suggestion popup. Captures selected text via macOS Accessibility API, provides AI-powered suggestions, and shows a glass-panel conversation UI.

## Architecture

```
macOS Accessibility API (AX)  →  Rust Backend (Tauri v2)  →  React Frontend (Vite)
   selection / frontmost app       commands / IPC             3 window modes
```

| Layer | Path | Role |
|-------|------|------|
| Rust backend | `src-tauri/src/` | Window mgmt, hotkeys, accessibility, suggestions, clipboard, storage |
| React frontend | `src/panel/` | FloatingBot, PanelApp, SuggestionPopup, SetupWizard, EditToast |
| Entry point | `src/main.tsx` | React root render, mode routing via `?mode=` query param |
| Vite config | `vite.config.ts` | Dev server on port 1420, builds to `../dist` |
| Tauri config | `src-tauri/tauri.conf.json` | `devUrl`, `beforeDevCommand`, CSP, bundle targets |

## Key Files

### Rust Backend (`src-tauri/src/`)

| File | Purpose |
|------|---------|
| `lib.rs` | App entry: `run()`, `setup()` — creates windows, registers hotkey, starts monitoring |
| `window.rs` | `create_main_window`, `create_bot_window`, `focus_main_panel`, `toggle_mini`, `ClampPosition` |
| `suggestion/mod.rs` | `SuggestionRequest/Response`, `compute_suggestions`, `TokenBudget` |
| `suggestion/commands.rs` | `handle_hotkey_trigger()`, `get_suggestion_data()`, `handle_accept_suggestion()`, `SuggestionState`, popup window create/show/hide |
| `accessibility/commands.rs` | `AccessibilityState`, `start_accessibility_monitoring()`, event processor, polling |
| `accessibility/macos.rs` | AX API: `trusted_impl()`, `read_selected_text_via_clipboard()`, `frontmost_pid()`, `selected_text()` |
| `commands.rs` | `get_clipboard_status`, `replay_last_session`, `send_message`, utility commands |
| `context/mod.rs` | Re-exports from `macos.rs` |
| `storage.rs` | `StorageLayout` — `~/.pointer/` dirs, `settings.json` path |
| `events.rs` | Event name constants |

### React Frontend (`src/panel/`)

| File | Purpose |
|------|---------|
| `PanelApp.tsx` | Main component: routes by `?mode=` param, renders bot/popup/setup/toast/panel |
| `FloatingBot.tsx` | 36px floating intercom bubble, clipboard status polling, click to open panel |
| `SuggestionPopup.tsx` | Fetches data on mount via `get_suggestion_data`, renders suggestions + actions |
| `SetupWizard.tsx` | Accessibility permission setup flow |
| `EditToast.tsx` | Success toast after suggestion applied |
| `state.ts` | React reducer: `INITIAL_STATE`, `reducer`, types (`ContextInfo`, `Message`, `Action`) |
| `usePointerEvents.ts` | Tauri event listeners: `pointer://provider-start/chunk/done/error` |
| `styles.css` | All panel styles including `.floating-bot__dot`, `.suggestion-popup`, glass effects |

## Window Modes

The same `index.html` renders different components based on the `?mode=` query parameter set in the webview URL:

| Mode | URL | Component | Window |
|------|-----|-----------|--------|
| (default) | `index.html` | `PanelApp` (default render) | Main panel (440×600) |
| `bot` | `index.html?mode=bot` | `FloatingBot` | Bot (44×44) |
| `suggestion` | `index.html?mode=suggestion` | `SuggestionPopup` | Popup (360×auto) |
| `setup` | `index.html?mode=setup` | `SetupWizard` | Setup (360×420) |
| `toast` | `index.html?mode=toast` | `EditToast` | Toast |

## Hotkey Flow (Option+Space)

1. User presses Option+Space → Tauri global shortcut fires in `lib.rs`
2. Handler calls `handle_hotkey_trigger()` directly in Rust (no frontend round-trip)
3. Reads frontmost app PID, checks for secure fields
4. Reads selected text via `read_selected_text_via_clipboard()` (Cmd+C simulation)
5. Falls back to AX API `selected_text(pid)` if clipboard fails
6. Computes suggestion via `compute_suggestions()`
7. Stores result in `SuggestionState` (Arc<Mutex<Option<SuggestionResponse>>>)
8. Creates/shows suggestion popup window at computed position
9. Popup mounts → calls `get_suggestion_data()` IPC → retrieves stored data (one-shot)

## Build & Run Commands

```bash
# Start dev with hot reload (cleans cache first)
npm run panel:dev

# Fast start (skip cache cleaning)
npm run panel:dev:fast

# Start with log file
npm run panel:dev:log

# Clean all caches (processes, dist, vite, settings)
npm run panel:clean

# Full clean rebuild
npm run panel:rebuild

# Build frontend only
npm run panel:build

# Follow dev logs
npm run panel:log

# Rust linting
npm run lint:rs
npm run lint:rs:fix     # auto-fix

# TypeScript checks
npm run typecheck
```

## Debugging Common Issues

### Windows not appearing
1. Check logs for `[pointer] window:` lines — confirm windows were created
2. Delete `~/.pointer/settings.json` and restart (stale position data)
3. Verify `devUrl` in `tauri.conf.json` points to `http://localhost:1420`
4. Check Vite dev server is running: `curl -s http://localhost:1420/index.html`
5. If transparent windows are invisible, the React app may have crashed — check browser console in Tauri devtools

### Hotkey not firing
1. Verify macOS Accessibility permission: System Settings → Privacy → Accessibility
2. Check logs for `[pointer] hotkey Option+Space registered`
3. Option+Space may conflict with other apps (Alfred, Raycast, Spotlight)
4. Check `[pointer] hotkey_trigger:` logs when pressing the hotkey

### Suggestion popup not showing
1. Ensure text is selected in a non-secure field (not password)
2. Check logs for `[pointer] hotkey_trigger:` sequence
3. Verify `get_suggestion_data` is being called from the popup component
4. Popup fetches data on mount via polling (15 retries, 100ms intervals)

### Build failures
1. Run `npm run panel:clean` first
2. Check Rust compilation: `cd src-tauri && cargo build -p pointer-panel`
3. Check Vite build: `npx vite build`
4. `cargo clean` in `src-tauri/` for stubborn Rust cache issues

## Storage Layout

```
~/.pointer/
  settings.json     — window positions, mini_mode, dock, theme, bot position
  drawer/           — agent output (last-result.json, drawer.html)
  sessions/         — conversation sessions (index.json, {id}.json)
  captures/         — screen captures
  logs/             — debug logs (pointer.log)
```

## CSP / Security

Content Security Policy in `tauri.conf.json`:
```
default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline';
img-src 'self' asset: data:; connect-src 'self' ipc:
```

`macOSPrivateApi: true` is required for accessibility and clipboard operations.

## Key Constants

| Constant | Value | Defined In |
|----------|-------|------------|
| `PANEL_WIDTH` | 440px | `window.rs` |
| `PANEL_HEIGHT` | 600px | `window.rs` |
| `BOT_SIZE` | 44px | `window.rs` |
| `POPUP_W` | 360px | `suggestion/commands.rs` |
| `POPUP_H_INIT` | 160px | `suggestion/commands.rs` |
| `Vite port` | 1420 | `vite.config.ts` |
| `Polling interval` | 300ms | `accessibility/commands.rs` |
| `Window labels` | `pointer-panel`, `pointer-bot`, `suggestion-popup` | `window.rs` / `suggestion/commands.rs` |
