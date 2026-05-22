# 06 — Storage and IPC

## Goal

Pointer needs durable local state without running a daemon or opening a port.

Storage should support:

- active session
- replay last result
- captures/screenshots
- settings
- provider diagnostics
- future history/search

## Directory Layout

Recommended target:

```txt
~/.pointer/
├── settings.json
├── drawer/
│   ├── drawer.html          # compatibility fallback
│   ├── drawer.json          # structured active render payload
│   └── input.json           # compatibility input channel
├── sessions/
│   ├── index.json
│   └── ses_<id>.json
├── captures/
│   └── region_<timestamp>.png
├── buffer/
│   └── ...                  # existing PointerBuffer compatibility
└── logs/
    └── pointer.log
```

## Session Schema

```json
{
  "id": "ses_01H...",
  "createdAt": "2026-05-21T12:00:00Z",
  "updatedAt": "2026-05-21T12:01:00Z",
  "mode": "text",
  "provider": "opencode",
  "status": "complete",
  "context": {
    "id": "ctx_01H...",
    "activeApp": "Chrome",
    "source": "selection",
    "selectedText": "...",
    "regionPath": null
  },
  "messages": [
    {
      "id": "msg_1",
      "role": "user",
      "content": "explain this",
      "createdAt": "..."
    },
    {
      "id": "msg_2",
      "role": "assistant",
      "content": "...",
      "createdAt": "...",
      "elapsedMs": 4200
    }
  ],
  "suggestions": ["Explain simpler", "Give exact fix"]
}
```

## Settings Schema

```json
{
  "version": 1,
  "activeProvider": "opencode",
  "theme": "dark",
  "dock": "cursor",
  "rememberWindowPosition": true,
  "privacy": {
    "saveHistory": true,
    "saveScreenshots": true,
    "maxHistoryItems": 100
  }
}
```

## Current File IPC

Current flow:

```txt
Node agent writes drawer.html
Tauri frontend polls mtime
Frontend reads file and injects HTML
```

Keep this as compatibility mode while backend features migrate.

## Target IPC

Preferred flow:

```txt
Frontend invoke(command)
Backend emits events
Frontend renders state directly
Backend persists session JSON
```

No polling required for core app behavior.

## Migration Path

### Step 1 — Add `drawer.json`

Node or Rust writes structured state:

```txt
~/.pointer/drawer/drawer.json
```

Frontend can prefer JSON and fallback to HTML.

### Step 2 — Event Rendering

Tauri backend emits events to frontend:

```txt
provider-start
provider-chunk
provider-done
session-updated
```

Frontend updates state without reading files.

### Step 3 — Remove HTML Dependency

Keep `drawer.html` only for:

- debug export
- external launchers
- emergency fallback

## Atomic Writes

All JSON writes should be atomic:

```txt
write temp file
fsync if necessary
rename temp → final
```

This prevents frontend reading partial JSON.

## History and Cleanup

Defaults:

| Item | Retention |
|---|---:|
| Sessions | last 100 |
| Captures | linked to sessions |
| Logs | rotate at 5MB |
| Buffer | existing RAM-based size policy |

Cleanup command:

```rust
#[tauri::command]
async fn clear_history(scope: ClearScope) -> Result<(), AppError>
```

Scopes:

- `sessions`
- `captures`
- `logs`
- `all`

## Privacy Controls

Users should be able to disable:

- history saving
- screenshot saving after provider response
- debug logs

When disabled, backend should still support current active session in memory.

## Path Safety

Allowed roots:

```txt
~/.pointer/
/tmp/pointer-* only during transition
```

Backend should reject arbitrary reads/writes from frontend.

## Acceptance Criteria

- Replay works after app restart.
- Session JSON is human-readable.
- Partial/corrupt JSON does not crash app.
- Captures used in replay are stable paths.
- User can clear local history.
- Frontend can render without injecting arbitrary full HTML in target architecture.
