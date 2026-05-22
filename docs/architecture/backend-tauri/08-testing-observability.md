# 08 — Testing and Observability

## Goal

The backend must be easy to verify because Pointer spans desktop APIs, provider processes, local files, and UI state.

Testing should answer:

- Did context capture work?
- Did provider invocation work?
- Did the panel state update correctly?
- Did storage/replay work?
- Did errors recover cleanly?

## Test Layers

| Layer | Tool | Purpose |
|---|---|---|
| Rust unit tests | `cargo test` | prompt builder, path validation, state machine |
| Rust integration tests | `cargo test` with temp dirs | storage/session/provider process wrappers |
| Frontend tests | future | render states from JSON/events |
| Manual E2E | scripts + hotkeys | macOS permission/provider/window flows |
| Diagnostics command | backend command | collect status in one report |

## Rust Unit Test Targets

### Storage

- creates `~/.pointer` equivalent in temp dir
- writes session JSON atomically
- handles corrupt JSON
- lists recent sessions
- clears history safely

### Security

- rejects paths outside allowed root
- allows capture paths inside root
- redacts secrets in logs
- command args are not shell-joined

### Prompt Builder

- text context prompt includes app/source/text
- region prompt includes image path
- huge text is truncated
- empty context produces general prompt

### State Machine

- valid transitions only
- provider error preserves context
- cancel moves to cancelled/error state
- complete persists session

## Provider Runtime Tests

Use fake provider binaries/scripts.

### Fake Success Provider

```bash
#!/usr/bin/env bash
echo "hello from fake provider"
```

### Fake Streaming Provider

```bash
#!/usr/bin/env bash
echo "chunk 1"
sleep 0.1
echo "chunk 2"
```

### Fake Timeout Provider

```bash
#!/usr/bin/env bash
sleep 999
```

Test cases:

| Case | Expected |
|---|---|
| provider success | done event + assistant message |
| provider stderr | normalized error if exit non-zero |
| timeout | process killed + timeout error |
| cancel | process killed + cancelled state |
| empty output | empty response error |

## Context Capture Tests

Automated testing of macOS desktop capture is limited. Use hybrid tests.

### Automated

- `pbpaste` fallback does not crash
- command timeout returns error
- parser handles cursor string format
- missing screenshot file returns cancelled/error

### Manual

- Chrome selected text
- VS Code selected text
- empty clipboard
- region capture cancel
- region capture success
- Screen Recording permission missing
- Accessibility permission missing

## Window Tests

Manual verification for now:

| Test | Expected |
|---|---|
| launch with `--x --y` | panel opens near coordinates |
| launch near screen edge | panel clamps onscreen |
| repeated hotkey | no duplicate panels |
| close with Cmd+W | process exits or hides cleanly |
| mini mode | session preserved |
| external monitor | opens on correct display |

## Diagnostics Command

Add command:

```rust
#[tauri::command]
async fn get_diagnostics() -> Result<Diagnostics, AppError>
```

Response:

```json
{
  "appVersion": "0.1.0",
  "platform": "macos",
  "storageOk": true,
  "storageDir": "~/.pointer",
  "providers": [
    { "id": "opencode", "available": true, "path": "/opt/homebrew/bin/opencode" }
  ],
  "permissions": {
    "screenRecording": "unknown|required|granted",
    "accessibility": "unknown|required|granted"
  },
  "lastError": null
}
```

## Logging

Recommended log file:

```txt
~/.pointer/logs/pointer.log
```

Log format:

```txt
2026-05-21T12:00:00Z INFO session.start session=ses_... mode=text provider=opencode
2026-05-21T12:00:02Z INFO provider.done session=ses_... elapsed_ms=2400 bytes=1820
2026-05-21T12:00:03Z WARN context.clipboard_fallback app=Chrome
```

Do not log full context by default.

## Verification Gates

### Gate 1 — Backend Compiles

```bash
cd src-tauri && cargo check
```

### Gate 2 — Storage Works

- temp storage root test passes
- session writes and reads
- replay last works

### Gate 3 — Provider Works

- fake provider success
- fake provider timeout
- real `opencode` detection if installed

### Gate 4 — Context Works

- text fallback
- active app capture
- region capture success/cancel

### Gate 5 — UI Events Work

- frontend receives state events
- streaming updates render
- error event renders error card

### Gate 6 — End-to-End

```txt
Select text → hotkey → panel → context card → response → replay
```

## Acceptance Criteria

- One diagnostics command can explain most failures.
- Provider timeout/cancel are tested.
- Storage tests do not touch real user data.
- Manual E2E checklist covers macOS permissions.
- Logs are useful without leaking sensitive context.
