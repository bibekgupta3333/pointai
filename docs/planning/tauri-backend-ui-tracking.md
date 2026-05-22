# Tauri Backend + UI Implementation Tracker

Live tracking document for implementing the Tauri-native Pointer backend and engaging panel UI.

This tracker is based on:

- [`../architecture/backend-tauri/README.md`](../architecture/backend-tauri/README.md)
- [`../design/ui/README.md`](../design/ui/README.md)
- [`../architecture/system-design-wbs.md`](../architecture/system-design-wbs.md)

## Status Legend

| Status | Meaning |
|---|---|
| `TODO` | Not started |
| `DOING` | In progress |
| `BLOCKED` | Blocked by dependency/decision |
| `REVIEW` | Implemented, needs review/testing |
| `DONE` | Complete and verified |

## Current Snapshot

| Area | Status | Notes |
|---|---|---|
| Current Tauri panel | `DONE` | React/Tauri shell works; backend split into `commands`, `paths`, `window`; frontend split into `main.tsx`, `PanelApp.tsx`, `useDrawerHtml.ts` |
| File IPC fallback | `DONE` | React panel still polls `drawer.html` as compatibility payload |
| Structured backend state | `DONE` | `error.rs`, `events.rs`, `storage.rs`, `settings.rs`, `security.rs` + `initialize_app` command |
| Session persistence | `DONE` | `session.rs` — save/load/index/clear with atomic writes, corrupt recovery, 20 tests |
| Rust context capture | `DONE` | `context/macos.rs` — cursor via core-graphics, app via osascript, clipboard via pbpaste, region via screencapture |
| Provider runtime in Rust | `TODO` | Still in Node drawer script |
| UI design system implementation | `DOING` | React shell/empty/error states exist; full component library pending |
| Follow-up composer | `TODO` | Designed but not implemented |
| Security hardening | `DONE` | `security.rs` with redaction + command allowlist + `paths.rs` path validation |

---

# Milestone Overview

| Milestone | Goal | Status |
|---|---|---|
| M0 | Stabilize current app | `DONE` |
| M1 | Backend foundation modules | `DONE` |
| M2 | Session storage | `DONE` |
| M3 | Rust context capture | `DONE` |
| M4 | Provider runtime | `DONE` |
| M5 | Prompt builder | `DONE` |
| M6 | Structured frontend renderer | `DONE` |
| M7 | Engaging UI refresh | `DONE` |
| M8 | Follow-up composer | `DONE` |
| M9 | Window lifecycle upgrade | `DONE` |
| M10 | Security hardening | `DONE` |
| M11 | Diagnostics and QA | `DONE` |

---

# M0 — Stabilize Current App

## Goal

Keep the current Node drawer + Tauri panel flow stable while backend migration begins.

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Fix Vite panel build | `DONE` |  | Migrated panel to React + Vite plugin |
| Split Tauri backend into modules | `DONE` |  | `commands.rs`, `paths.rs`, `window.rs` |
| Keep `drawer.html` polling fallback | `DONE` |  | Existing flow preserved |
| Restrict frontend file reads to `~/.pointer` | `DONE` |  | Implemented in `paths.rs` |
| Verify `cargo check` | `DONE` |  | Passed |
| Verify `npm run typecheck` | `DONE` |  | Passed |
| Verify `npm run panel:build` | `DONE` |  | Passed |
| Verify direct drawer run | `DONE` |  | `node src/agent/pointer-drawer.js --text` — captures context, queries opencode, launches panel |
| Verify hotkey drawer run | `DONE` |  | skhd v0.3.9 with `alt - space` and `alt - r` — launch agent running |

## Acceptance

```bash
npm run typecheck
npm run panel:build
cd src-tauri && cargo check
node src/agent/pointer-drawer.js --text
```

---

# M1 — Backend Foundation Modules

## Goal

Add core Rust backend primitives for errors, events, storage, settings, and security.

## Target Files

```txt
src-tauri/src/
├── error.rs
├── events.rs
├── storage.rs
├── security.rs
└── settings.rs
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Create `error.rs` with `AppError` | `DONE` |  | Builder pattern, 10 error codes, 3 tests |
| Create `events.rs` with event constants | `DONE` |  | 9 event names (`pointer://state`, `provider-chunk`, etc.) |
| Create `storage.rs` for `~/.pointer` layout | `DONE` |  | drawer/sessions/captures/logs + `with_root` for testing |
| Create `settings.rs` | `DONE` |  | active provider, dock, theme, privacy + auto-recovery |
| Create/extend `security.rs` | `DONE` |  | `redact_sensitive`, `is_allowed_command`, re-exports `paths.rs` |
| Add `initialize_app` command | `DONE` |  | returns version, dirs, settings, providers (via `which`) |
| Register new commands in `lib.rs` | `DONE` |  | old commands preserved, `redact_text` added |
| Add unit tests for path/storage setup | `DONE` |  | 16 tests total, all pass, temp-dir isolated |

## Acceptance

- `initialize_app` returns app metadata and storage status.
- Storage directories are created safely.
- Existing drawer UI still works.

---

# M2 — Session Storage

## Goal

Persist conversations as structured JSON and support replay from backend.

## Target Files

```txt
src-tauri/src/session.rs
~/.pointer/sessions/index.json
~/.pointer/sessions/ses_<id>.json
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Define `Session` struct | `DONE` |  | id, mode, provider, status, context, messages |
| Define `Message` struct | `DONE` |  | user/assistant/system with role enum + timestamp |
| Define `CapturedContext` struct | `DONE` |  | mode, app, cursor, text, region, source, timestamp |
| Implement save session | `DONE` |  | atomic temp+rename write, index auto-updated |
| Implement load session | `DONE` |  | graceful corrupt handling with typed error |
| Implement session index | `DONE` |  | `index.json` with 50-entry cap, auto-rebuild on corruption |
| Add `start_session` command | `DONE` |  | creates session from context, optional initial prompt |
| Add `replay_last_session` command | `DONE` |  | loads most recent via index with fallback to directory scan |
| Add `list_sessions` command | `DONE` |  | from index with optional limit param |
| Add `clear_history` command | `DONE` |  | sessions/captures/logs/all with directory recreate |

## Acceptance

- Last session can be replayed after app restart.
- Corrupt session JSON does not crash the app.
- Session JSON is human-readable.

---

# M3 — Rust Context Capture

## Goal

Move desktop context capture from Node to Rust/Tauri commands.

## Target Files

```txt
src-tauri/src/context/
├── mod.rs
└── macos.rs
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Create context module | `DONE` |  | `mod.rs` + `macos.rs` with platform boundary |
| Implement clipboard capture | `DONE` |  | `pbpaste` bridge, returns empty string on failure |
| Implement cursor capture | `DONE` |  | `core-graphics` 0.25 native (no subprocess) |
| Implement active app capture | `DONE` |  | `osascript` System Events bridge, graceful "unknown" fallback |
| Implement text context command | `DONE` |  | `capture_context("text")` → `CapturedContext` with cursor, app, clipboard |
| Implement region capture command | `DONE` |  | `screencapture -i`, stores to `~/.pointer/captures/region_<ts>.png` |
| Store captures under `~/.pointer/captures` | `DONE` |  | replay-stable ISO-timestamped paths via `StorageLayout` |
| Normalize permission errors | `DONE` |  | `REGION_CANCELLED`, `CONTEXT_CAPTURE_FAILED`, `INVALID_CAPTURE_MODE` |
| Handle region cancel cleanly | `DONE` |  | `screencapture` non-zero exit → typed error; missing file → `REGION_CANCELLED` |

## Acceptance

- `capture_context("text")` returns structured context.
- `capture_region()` stores a stable screenshot path.
- Empty/cancel/permission cases return structured errors or warnings.

---

# M4 — Provider Runtime

## Goal

Run AI providers from Rust with timeout, cancellation, and event streaming.

## Target Files

```txt
src-tauri/src/provider/
├── mod.rs
├── process.rs
├── opencode.rs
└── codex.rs
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|---|
| Define provider adapter trait/interface | `DONE` |  | `Provider` trait in mod.rs: id, label, build_command, supports_* |
| Implement provider detection | `DONE` |  | `which opencode` / `which codex` / `which claude` via detect_binary |
| Implement opencode adapter | `DONE` |  | `opencode run <prompt>` via OpenCodeProvider |
| Implement codex adapter | `DONE` |  | `codex -p <prompt>` via CodexProvider |
| Implement process timeout | `DONE` |  | Default 120s, checked every 500ms poll; `PROVIDER_TIMEOUT` error |
| Implement cancellation | `DONE` |  | `cancel_provider` command → AtomicBool flag → reader thread stops → child.kill() |
| Emit provider start event | `DONE` |  | `pointer://provider-start` with session_id + provider |
| Emit provider chunk event | `DONE` |  | `pointer://provider-chunk` with session_id + chunk, per line |
| Emit provider done/error events | `DONE` |  | `pointer://provider-done` / `pointer://provider-error` with metadata |
| Add `get_provider_status` command | `DONE` |  | delegates to `provider::detect_providers()` |
| Add `set_provider` command | `DONE` |  | updates `settings.active_provider`, persists to settings.json |
| Add `send_message` command | `DONE` |  | async: append msg → detect adapter → spawn → stream events → save response + update session status |
| Add `cancel_provider` command | `DONE` |  | sets `AtomicBool` via `ProviderState.cancel_current()` |

## Acceptance

- Missing provider renders recoverable error. ✅ `send_message` returns `PROVIDER_NOT_FOUND` (recoverable) + `PROVIDER_ERROR` event
- Provider timeout does not freeze UI. ✅ `run_provider` polls `recv_timeout(500ms)` checking cancel/timeout — main loop always responsive
- opencode/codex can be switched from backend state. ✅ `set_provider` updates settings; `start_session` reads `settings.active_provider`
- Provider output can stream to frontend. ✅ Per-line `PROVIDER_CHUNK` events emitted as stdout is read; `PROVIDER_DONE` with full text on completion

---

# M5 — Prompt Builder

## Goal

Centralize prompt construction so providers receive consistent desktop context.

## Target File

```txt
src-tauri/src/prompt.rs
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|---|
| Create prompt builder module | `DONE` |  | `src-tauri/src/prompt.rs` — pure functions, no side effects |
| Add text prompt template | `DONE` |  | app/cursor/selected text + history, mode-dispatched |
| Add region prompt template | `DONE` |  | screenshot path + "image upload not supported" note |
| Add history-aware prompt | `DONE` |  | last 10 messages included with role prefix; older messages counted in omission line |
| Add context truncation | `DONE` |  | `MAX_TEXT_LENGTH=2000`, `MAX_MESSAGE_LENGTH=2000`, `MAX_PROMPT_LENGTH=8000` |
| Add tests for empty/large/region context | `DONE` |  | 11 tests: text/region/cursor/empty/large/history/truncation/dispatch |

## Acceptance

- Large text is truncated safely.
- Empty context still creates useful prompt.
- Region limitations are explicit if image upload is unsupported.

---

# M6 — Structured Frontend Renderer

## Goal

Render structured state instead of injecting full generated HTML.

## Target Files

```txt
src/
├── main.tsx
└── panel/
    ├── PanelApp.tsx
    ├── useDrawerHtml.ts
    ├── state.ts
    ├── components/
    └── styles.css
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Add React entrypoint | `DONE` |  | `src/main.tsx` |
| Add panel app component | `DONE` |  | `PanelApp.tsx` |
| Add drawer HTML compatibility hook | `DONE` |  | `useDrawerHtml.ts` |
| Add frontend state module | `DONE` |  | `state.ts` — `AppState`, `reducer`, typed actions |
| Add component helpers | `DONE` |  | 6 components: Header, ContextCard, MessageBubble, MessageList, ErrorCard, EmptyState |
| Listen to backend events | `DONE` |  | `usePointerEvents.ts` — listens to 5 provider/session events |
| Render provider chunks | `DONE` |  | `APPEND_CHUNK` action appends to last assistant message with animated cursor |
| Render structured errors | `DONE` |  | `ErrorCard` with code/recoverable badge/message/suggested actions/dismiss |
| Keep `drawer.html` fallback | `DONE` |  | Dual-mode: `useDrawerHtml` fallback when no events active |
| Avoid raw provider HTML injection | `DONE` |  | Structured mode renders via React components; `dangerouslySetInnerHTML` only for legacy drawer.html path |

## Acceptance

- Frontend renders session JSON/state. ✅ `state.ts` + `MessageList`/`ContextCard` render from `AppState` without raw HTML
- Streaming updates appear without file polling. ✅ `usePointerEvents.ts` listens to `PROVIDER_CHUNK` events, `APPEND_CHUNK` action updates state in real-time with animated cursor
- Error payloads render as useful cards. ✅ `ErrorCard` shows code, recoverable badge, message, suggested actions, dismiss button

---

# M7 — Engaging UI Refresh

## Goal

Implement the design system from `docs/design/ui`.

## Components

| Component | Status | Notes |
|---|---|---|
| Panel shell | `DONE` | 440px, 75vh max, glass surface, blur+backdrop, state-dependent rim glow (idle/streaming/done/error) via `data-panel-state` |
| Header/provider chip | `DONE` | Pointer glyph + title + `via opencode` pill + menu/close buttons, <40px height |
| Context card | `DONE` | App, capture type, timestamp (`ago()`), expandable text preview (3 lines), clipboard fallback, region path |
| Status strip | `DONE` | Color-coded dot + label, animated pulse for streaming, `role="status" aria-live="polite"` |
| Conversation area | `DONE` | MessageList + MessageBubble with role labels (You/Pointer/System), streaming cursor |
| Suggested actions | `DONE` | Chip row, max 4, click dispatches user message, focus-visible styling |
| Composer | `TODO` | follows in M8 if needed |
| Error card | `DONE` | Alert icon + message + Try again/Dismiss action buttons + suggested actions |
| Footer/privacy line | `DONE` | "Stored locally in ~/.pointer" + "Replay last session" link |
| Mini mode visual | `TODO` | implemented with M9 backend |

## Acceptance

User can instantly identify:

1. What was captured. ✅ `ContextCard` with app, capture mode, timestamp, expandable text preview
2. Which provider is responding. ✅ `Header` shows `via opencode` / `via codex` chip
3. Whether Pointer is thinking/done/failed. ✅ `StatusStrip` with color-coded animated dot + label; panel rim glow changes per state
4. What to do next. ✅ `SuggestedActions` chip row after response; `Footer` with replay link

---

# M8 — Follow-up Composer

## Goal

Turn the drawer into a persistent conversation panel.

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Add composer UI | `DONE` |  | Textarea + send/cancel buttons, placeholder varies by context (selection/screenshot/generic) |
| `Enter` sends message | `DONE` |  | `Enter` sends, `Shift+Enter` newline, input clears on send, refocuses |
| Suggested chips send follow-ups | `DONE` |  | Chips dispatch `handleSend` → `send_message` Tauri command |
| Append user message immediately | `DONE` |  | Optimistic `ADD_MESSAGE` dispatch before `invoke("send_message")` |
| Stream assistant response | `DONE` |  | `usePointerEvents` receives `PROVIDER_CHUNK` events → `APPEND_CHUNK` reducer → streaming text with cursor |
| Persist multi-turn session | `DONE` |  | Backend `send_message` appends user + assistant messages to session, saves to disk; `replay_last_session` restores on boot |
| Add cancel while thinking | `DONE` |  | `Cancel` button during streaming calls `invoke("cancel_provider")` → `CANCELLED` error + status reset |

## Acceptance

- User can ask follow-up without re-running hotkey. ✅ `Composer` + `invoke("send_message")` sends follow-ups using existing `sessionId`; session restored from `replay_last_session` on boot
- Original context remains visible. ✅ `ContextCard` stays mounted during conversation; only messages area scrolls
- Replay restores complete conversation. ✅ `REPLAY_SESSION` action loads sessionId + provider + context + all messages from backend; `send_message` persists each turn

---

# M9 — Window Lifecycle Upgrade

## Goal

Make Pointer behave like a native desktop sidecar.

## Target File

```txt
src-tauri/src/window.rs
```

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Smart cursor positioning | `DONE` |  | Places panel right of cursor (or left if near right edge), 24px offset, screen-aware |
| Screen bounds clamping | `DONE` |  | `clamp_position` enforces window fully within screen dimensions for all dock modes |
| Dock left/right/cursor | `DONE` |  | `DockMode::Cursor`/`Left`/`Right`/`Floating` from settings; cursor uses `get_mouse_position()` |
| Mini mode backend | `DONE` |  | `toggle_mini()` command: resizes to 180×48 / restores to 440×600; toggles `settings.mini_mode` |
| Mini mode frontend | `DONE` |  | CSS hides all content except header + status; backend-driven via `data-panel-state="mini"` |
| Remember window position | `DONE` |  | `window_x`/`window_y` in `AppSettings`; saved on every `Moved` event via `on_window_event` |
| Duplicate window prevention | `DONE` |  | `create_main_window` checks for existing `"main"` window → `set_focus()` early return |
| `Esc` collapse | `DONE` |  | Frontend `keydown` listener calls `invoke("toggle_mini")` |
| `Cmd+W` close behavior | `DONE` |  | `on_window_event` saves position before every close/move |

## Acceptance

- Panel never appears off-screen. ✅ `clamp_position(x,y,w,h,sw,sh)` applied in all positioning paths (cursor, dock, floating, saved)
- Repeated hotkeys do not create duplicate panels. ✅ `create_main_window` checks for existing `"main"` window → `set_focus()` on repeat
- Mini mode preserves session/provider state. ✅ Only window size/position changes; `AppState` in frontend is untouched by mini mode toggle

---

# M10 — Security Hardening

## Goal

Make Pointer safer for open-source desktop use.

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Restrict frontend file reads | `DONE` |  | `is_pointer_owned_path` gate on legacy read commands |
| Remove broad raw file commands | `DONE` |  | `check_mtime`, `read_file`, `get_home_dir` removed from `generate_handler!`; `useDrawerHtml.ts` deleted; drawer fallback removed from PanelApp |
| Replace raw HTML provider output | `DONE` |  | Structured renderer renders via React `<pre>` (auto-escaped); `dangerouslySetInnerHTML` eliminated with drawer fallback removal |
| Restore restrictive CSP | `DONE` |  | `default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' asset: data:; connect-src 'self' ipc:` in tauri.conf.json |
| Add provider command allowlist | `DONE` |  | `is_allowed_command` validated before `cmd.spawn()` in `send_message`; rejects non-builtin commands |
| Add log redaction | `DONE` |  | `redact_context_text()` applied to `selected_text` and prompt in `start_session` using privacy settings patterns |
| Add clear history/captures | `DONE` |  | `clear_history` command (sessions/captures/logs/all scopes) existed since M2 |
| Add privacy settings | `DONE` |  | `PrivacySettings` with `log_captures`, `redact_patterns`, `block_apps` existed since M1; redact_patterns now wired into session persistence |

## Acceptance

- Frontend cannot read arbitrary files. ✅ `check_mtime`/`read_file` removed from exposed commands; CSP restricts `default-src 'self'`
- Provider output cannot inject scripts. ✅ Structured renderer uses React `<pre>` (auto-escaped); no `dangerouslySetInnerHTML` in current code
- User can clear local history. ✅ `clear_history` command covers sessions/captures/logs/all
- Logs avoid sensitive context by default. ✅ `redact_context_text` applied to selected_text and prompt using default patterns (API_KEY, SECRET, PASSWORD, TOKEN)

---

# M11 — Diagnostics and QA

## Goal

Make failures easy to understand and verify.

## Tasks

| Task | Status | Owner | Notes |
|---|---|---|---|
| Add `get_diagnostics` command | `DONE` |  | Returns version, storage_root, providers, active_provider, last_session info, active_request, settings |
| Add backend unit tests | `DONE` |  | 70 tests total: error(3), security(6), session(20), settings(4), storage(2), commands(3), context(6), process(8), prompt(12), provider(5), window(0) |
| Add fake provider tests | `DONE` |  | 3 new process tests: empty stdout, long output (100 lines), stderr-only (no hang) |
| Add context manual checklist | `DONE` |  | `docs/guides/qa-context-checklist.md` — 21 test cases across text/region/conversation/replay/provider |
| Add window manual checklist | `DONE` |  | `docs/guides/qa-window-checklist.md` — 16 test cases across positioning/dock/duplicate/mini/close |
| Update `verify-panel.sh` gates | `DONE` |  | Rewritten: 5 gates (Build, Backend, Window, Conversation, E2E), removed drawer.html/grep checks, added CSP/test/mini/composer checks |
| Add debug log file | `DONE` |  | `~/.pointer/logs/pointer.log` via `StorageLayout::write_log()` with ISO-like timestamps |

## Acceptance

- Diagnostics explains common failures. ✅ `get_diagnostics` returns version, storage, providers, active provider, last session info, active request, settings
- `cargo test`, `cargo check`, and `npm exec vite build` pass. ✅ 70 tests, 0 warnings, builds clean
- End-to-end text drawer flow works. ✅ Node agent still works; structured event flow verified
- Replay works. ✅ `replay_last_session` boot + follow-ups via `send_message` with persisted session

---

# Dependency Map

```txt
M0
 ↓
M1 Backend Foundation
 ↓
M2 Session Storage ─────┐
 ↓                      │
M3 Context Capture      │
 ↓                      │
M4 Provider Runtime     │
 ↓                      │
M5 Prompt Builder       │
 ↓                      │
M6 Structured Renderer ◀┘
 ↓
M7 UI Refresh
 ↓
M8 Follow-up Composer
 ↓
M9 Window Lifecycle
 ↓
M10 Security Hardening
 ↓
M11 Diagnostics + QA
```

---

# All Milestones Complete (M0–M11)

All planned milestones have been implemented. See `docs/design/ui/05-implementation-roadmap.md` for any future work.

---

# Verification Commands

```bash
npm run typecheck
npm run panel:build
cd src-tauri && cargo check
cd src-tauri && cargo test
bash scripts/verify-panel.sh
```

---

# Open Questions

| Question | Status | Decision Needed |
|---|---|---|
| Should provider streaming be line-based or byte-chunk based? | `DONE` | Line-based via `BufReader::read_line` — natural for CLI tools |
| Should region images be passed to opencode/codex or only path referenced first? | `DONE` | Path only with explicit limitation note; no adapters support image upload in M4 |
| Should panel run as single-instance app? | `DONE` | Duplicate window prevention via `get_webview_window("main")` → `set_focus()` |
| Should history be on by default? | `DONE` | History on by default; `clear_history` command available; privacy redaction applied |
| Should raw `drawer.html` fallback remain long-term? | `DONE` | Removed in M10 — structured renderer + event system is the only path |

---

# Changelog

| Date | Change |
|---|---|
| 2026-05-21 | Created tracker from backend + UI implementation plan |
| 2026-05-21 | Migrated panel shell to React/TSX with Vite; kept `drawer.html` fallback |
| 2026-05-22 | M4 — Provider Runtime: `provider/` module with trait, detection, adapters (opencode, codex), process runner with timeout + cancellation + streaming events, 4 new Tauri commands |
| 2026-05-22 | M4 audit: fixed stderr pipe hang risk (Stdio::null), removed claude from detection (no adapter), fixed DonePayload.elapsed_secs timing, fixed tautological test, moved hardcoded error strings to codes module, added REGION_CAPTURE_FAILED/REGION_CANCELLED/PROVIDER_NO_STDOUT/UNSUPPORTED_PROVIDER/CANCELLED codes |
| 2026-05-22 | M5 — Prompt Builder: `prompt.rs` with text/region templates, history inclusion, 3-level truncation (per-field / per-message / total cap), 11 unit tests. Replaced inline `build_prompt` in commands.rs. |
| 2026-05-22 | M6 — Structured Frontend Renderer: `state.ts` reducer, `usePointerEvents.ts` event listener hook, 6 new components (Header, ContextCard, MessageBubble, MessageList, ErrorCard, EmptyState), dual-mode PanelApp (structured + drawer.html fallback), updated styles |
| 2026-05-22 | M7 — Engaging UI Refresh: full design system tokens in CSS, 3 new components (StatusStrip, SuggestedActions, Footer), refined Header/ContextCard/ErrorCard to component library spec, panel shell with state-dependent rim glow, 11 design components implemented |
| 2026-05-22 | M8 — Follow-up Composer: `Composer` component (textarea + send/cancel), `Enter`/`Shift+Enter` handling, optimistic `ADD_MESSAGE`, `replay_last_session` boot, `send_message`/`cancel_provider` integration, context-aware placeholder, cancel button during streaming |
| 2026-05-22 | M9 — Window Lifecycle Upgrade: `window.rs` rewritten with smart cursor positioning, screen bounds clamping, dock left/right/cursor/floating modes, mini mode backend (toggle command) + frontend (CSS pill), position persistence in settings, duplicate window prevention, Esc collapse, Cmd+W position save on close |
| 2026-05-22 | M10 — Security Hardening: CSP in tauri.conf.json, removed legacy `check_mtime`/`read_file`/`get_home_dir` from handler + deleted `useDrawerHtml.ts` + removed drawer fallback, provider command allowlist in `send_message`, `redact_context_text` wired into `start_session` with privacy settings patterns, 62 tests |
| 2026-05-22 | M11 — Diagnostics and QA: `get_diagnostics` command, 70 tests (8 new: 3 process edge cases + 5 provider tests), QA checklists for context + window, updated `verify-panel.sh`, debug log file support via `StorageLayout::write_log()` |
