# 02 — Tauri Command API

## API Design Principles

- Commands should be small and typed.
- Long-running work should emit events, not block `invoke`.
- All errors should be structured and user-recoverable.
- Frontend should not read arbitrary filesystem paths directly.
- Commands should map to product actions, not internal implementation details.

## Command Categories

```txt
Window Commands
Context Commands
Session Commands
Provider Commands
Storage Commands
Settings Commands
Diagnostics Commands
```

## Core Commands

### `initialize_app`

Loads settings, validates storage directories, detects providers, returns initial state.

```rust
#[tauri::command]
async fn initialize_app() -> Result<AppInit, AppError>
```

Response:

```json
{
  "version": "0.1.0",
  "storageDir": "~/.pointer",
  "availableProviders": ["opencode", "codex"],
  "activeProvider": "opencode",
  "settings": {
    "dock": "cursor",
    "theme": "dark"
  }
}
```

### `capture_context`

Captures desktop context.

```rust
#[tauri::command]
async fn capture_context(mode: CaptureMode) -> Result<CapturedContext, AppError>
```

Request:

```json
{ "mode": "text" }
```

Response:

```json
{
  "id": "ctx_...",
  "mode": "text",
  "activeApp": "Chrome",
  "bundleId": "com.google.Chrome",
  "cursorX": 842,
  "cursorY": 533,
  "selectedText": "AccessDeniedException...",
  "source": "selection | clipboard | region | none",
  "capturedAt": "2026-05-21T12:00:00Z"
}
```

### `capture_region`

Starts interactive region capture using OS tooling.

```rust
#[tauri::command]
async fn capture_region() -> Result<CapturedContext, AppError>
```

Notes:

- On macOS, bridge to `screencapture -i` first.
- Return `cancelled: true` if user cancels.
- Store screenshots in `~/.pointer/captures/`, not `/tmp`, for replay stability.

### `start_session`

Creates a new conversation session from captured context.

```rust
#[tauri::command]
async fn start_session(context: CapturedContext, prompt: Option<String>) -> Result<SessionSummary, AppError>
```

### `send_message`

Sends a user message to the active provider. Returns immediately after queueing. Streaming arrives through events.

```rust
#[tauri::command]
async fn send_message(session_id: String, message: String) -> Result<MessageAck, AppError>
```

### `cancel_provider`

Cancels active provider request.

```rust
#[tauri::command]
async fn cancel_provider(session_id: String) -> Result<(), AppError>
```

### `replay_last_session`

Loads the last saved session.

```rust
#[tauri::command]
async fn replay_last_session() -> Result<Session, AppError>
```

### `list_sessions`

Lists recent sessions for future history/search UI.

```rust
#[tauri::command]
async fn list_sessions(limit: Option<u32>) -> Result<Vec<SessionSummary>, AppError>
```

### `set_provider`

Switches active provider.

```rust
#[tauri::command]
async fn set_provider(provider_id: String) -> Result<ProviderInfo, AppError>
```

### `get_provider_status`

Detects provider availability.

```rust
#[tauri::command]
async fn get_provider_status() -> Result<Vec<ProviderInfo>, AppError>
```

Response:

```json
[
  {
    "id": "opencode",
    "label": "opencode",
    "available": true,
    "path": "/opt/homebrew/bin/opencode",
    "supportsImages": false,
    "supportsSession": false
  }
]
```

### `set_window_mode`

Dock, undock, collapse, restore.

```rust
#[tauri::command]
async fn set_window_mode(mode: WindowMode) -> Result<(), AppError>
```

Request:

```json
{ "mode": "dock_right" }
```

### `copy_to_clipboard`

Centralizes clipboard writes through backend for safety and consistency.

```rust
#[tauri::command]
async fn copy_to_clipboard(text: String) -> Result<(), AppError>
```

## Event API

Use events for anything asynchronous.

### Event Names

| Event | Payload | Purpose |
|---|---|---|
| `pointer://state` | `StateEvent` | State transition |
| `pointer://context-ready` | `CapturedContext` | Context captured |
| `pointer://provider-start` | `ProviderStart` | Provider spawned |
| `pointer://provider-chunk` | `ProviderChunk` | Streaming text |
| `pointer://provider-done` | `ProviderDone` | Provider completed |
| `pointer://provider-error` | `AppError` | Provider failed |
| `pointer://session-updated` | `Session` | Persisted session changed |
| `pointer://window-mode` | `WindowMode` | Dock/collapse changed |
| `pointer://diagnostic` | `DiagnosticEvent` | Debug log event |

### Example Streaming Flow

```txt
frontend invoke(send_message)
  ↓
backend emits pointer://provider-start
  ↓
backend emits pointer://provider-chunk repeatedly
  ↓
backend emits pointer://provider-done
  ↓
backend emits pointer://session-updated
```

## Error Shape

All command errors should serialize as:

```json
{
  "code": "PROVIDER_NOT_FOUND",
  "message": "opencode is not installed or not in PATH.",
  "recoverable": true,
  "suggestedActions": ["Install opencode", "Switch provider"],
  "debug": "spawn opencode ENOENT"
}
```

## Command Registration

Target `lib.rs` pattern:

```rust
.invoke_handler(tauri::generate_handler![
    initialize_app,
    capture_context,
    capture_region,
    start_session,
    send_message,
    cancel_provider,
    replay_last_session,
    list_sessions,
    set_provider,
    get_provider_status,
    set_window_mode,
    copy_to_clipboard,
])
```

## Migration From Current Commands

Current commands:

- `check_mtime`
- `read_file`
- `get_home_dir`

Keep them temporarily for backward compatibility, then replace with:

- `initialize_app`
- `load_active_session`
- event-driven state updates

## API Acceptance Criteria

- No provider request blocks the webview thread.
- Errors are structured and renderable.
- Frontend never needs unrestricted arbitrary file reads.
- Streaming works without polling files.
- Commands are documented with example payloads.
