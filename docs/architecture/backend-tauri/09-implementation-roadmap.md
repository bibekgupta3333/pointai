# 09 — Implementation Roadmap

This roadmap moves Pointer from Node-orchestrated drawer output to a Tauri-native backend without breaking the existing workflow.

## Phase 0 — Stabilize Current Backend

Files:

- `src/index.html`
- `src-tauri/src/lib.rs`
- `src/agent/pointer-drawer.js`

Tasks:

- Keep React/Vite panel build passing (`src/main.tsx`, `src/panel/*`).
- Keep existing commands: `check_mtime`, `read_file`, `get_home_dir`.
- Add structured errors to drawer HTML generation.
- Ensure panel launch does not duplicate windows.

Acceptance:

- `npm exec vite build` succeeds.
- `cargo check` succeeds.
- Existing hotkey flow still works.

## Phase 1 — Backend Foundation Modules

Add Rust modules:

```txt
commands.rs
error.rs
storage.rs
security.rs
events.rs
```

Tasks:

- Define `AppError`.
- Define shared payload types.
- Add app initialization command.
- Add storage root setup under `~/.pointer`.
- Add path validation helpers.

Acceptance:

- `initialize_app` returns settings/provider/storage status.
- Unit tests cover path validation and storage setup.

## Phase 2 — Session Storage

Add:

```txt
session.rs
```

Tasks:

- Define `Session`, `Message`, `CapturedContext`.
- Save/load session JSON.
- Implement `replay_last_session`.
- Write session index.

Acceptance:

- replay works through backend command.
- sessions survive app restart.
- corrupt session files do not crash app.

## Phase 3 — Context Capture in Rust

Add:

```txt
context/mod.rs
context/macos.rs
```

Tasks:

- Implement clipboard/text capture.
- Implement cursor capture.
- Implement active app capture.
- Implement region capture via `screencapture`.
- Normalize permission/cancel/timeouts.

Acceptance:

- `capture_context("text")` returns structured context.
- `capture_region()` stores screenshot in `~/.pointer/captures`.
- empty/cancel cases are recoverable.

## Phase 4 — Provider Runtime

Add:

```txt
provider/mod.rs
provider/process.rs
provider/opencode.rs
provider/codex.rs
```

Tasks:

- Detect providers.
- Build prompts centrally.
- Run one-shot provider calls.
- Emit provider start/done/error events.
- Add timeout and cancellation.

Acceptance:

- fake provider tests pass.
- opencode/codex detection works.
- provider failure renders user-friendly error.

## Phase 5 — Event-Driven Frontend

Files:

- `src/index.html`
- `src/panel/PanelApp.tsx`
- `src/panel/useDrawerHtml.ts`
- future `src/panel/components/*`

Tasks:

- Listen for backend events in React.
- Render session state from JSON objects.
- Keep `drawer.html` fallback through `useDrawerHtml`.
- Stop relying on polling for main flow.

Acceptance:

- provider chunks update panel without file polling.
- context card renders from backend payload.
- error state renders from `AppError`.

## Phase 6 — Follow-up Composer

Tasks:

- Implement `send_message` command.
- Append user/assistant messages to session.
- Support suggestion chips as follow-up messages.
- Persist session after each turn.

Acceptance:

- user can ask follow-up without re-running hotkey.
- original context remains visible.
- conversation replay includes all turns.

## Phase 7 — Window Management Upgrade

Files:

- `window.rs`
- `src-tauri/src/lib.rs`

Tasks:

- Implement smart positioning.
- Add dock modes.
- Add mini mode.
- Add single-instance behavior.
- Persist window settings.

Acceptance:

- panel opens onscreen near cursor.
- repeated hotkeys update existing window.
- mini mode preserves session/provider state.

## Phase 8 — Security Hardening

Tasks:

- Remove arbitrary frontend file read commands or restrict them.
- Replace raw HTML injection with structured rendering.
- Restore restrictive CSP.
- Add clear history command.
- Add log redaction.

Acceptance:

- frontend cannot read arbitrary paths.
- provider output is not raw HTML-injected.
- history/captures can be cleared.
- logs avoid full selected text by default.

## Phase 9 — Diagnostics and QA

Tasks:

- Add `get_diagnostics` command.
- Add log viewer/debug export.
- Add backend verification script.
- Update `scripts/verify-panel.sh` for Tauri backend gates.

Acceptance:

- diagnostics report explains provider/storage/permission status.
- verification covers compile, storage, provider, context, E2E.

## Suggested First Sprint

1. Create `error.rs`, `storage.rs`, `security.rs`.
2. Add `initialize_app` and `get_provider_status`.
3. Add session schema and `replay_last_session`.
4. Add `capture_context` in Rust using current shell commands.
5. Keep frontend polling fallback.

## Migration Rule

Do not remove a working Node path until the Tauri equivalent has:

- structured command
- event or response payload
- error handling
- storage/replay behavior
- manual verification

## End State

When complete:

```txt
Hotkey launches Tauri
Tauri captures context
Tauri opens/updates panel
Tauri streams provider response
Frontend renders structured state
Tauri persists replayable sessions
Node scripts become optional launchers/extensions
```
