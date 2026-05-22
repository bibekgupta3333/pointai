# 04 — Context Capture

## Goal

Capture enough desktop context to let the provider answer without forcing the user to copy/paste or explain what they were viewing.

## Context Types

| Type | Description | Current Method | Target Backend Method |
|---|---|---|---|
| Cursor position | x/y screen point | `osascript` / Python Quartz | Rust shell bridge, later native macOS API |
| Active app | frontmost app name/bundle | `osascript` / AppKit Python | Rust shell bridge, later native macOS API |
| Selected text | highlighted or clipboard text | `pbpaste` | service input, clipboard fallback, Accessibility later |
| Region screenshot | user-dragged screenshot | `screencapture -i` | Rust command spawning `screencapture` |
| Full screenshot | screen capture | `screencapture` | controlled backend capture command |
| Accessibility info | element under cursor | partial | future native AX integration |

## Capture Result Schema

```json
{
  "id": "ctx_01H...",
  "mode": "text",
  "source": "selection",
  "activeApp": "Google Chrome",
  "bundleId": "com.google.Chrome",
  "cursorX": 842,
  "cursorY": 533,
  "selectedText": "AccessDeniedException...",
  "selectedTextLength": 342,
  "regionPath": null,
  "regionBounds": null,
  "capturedAt": "2026-05-21T12:00:00Z",
  "warnings": []
}
```

## Capture Modes

### Text Mode

Order of preference:

1. macOS Service input if invoked through Services/right-click.
2. Accessibility selected text API, future.
3. Clipboard fallback via `pbpaste`.
4. Empty context state.

Important UX distinction:

- If the backend uses clipboard, mark `source: "clipboard"`.
- Do not label clipboard as selected text.

### Region Mode

Flow:

```txt
invoke capture_region
  ↓
backend spawns screencapture -i -x <path>
  ↓
user drags region or cancels
  ↓
backend validates file exists and non-empty
  ↓
context result includes regionPath
```

Recommended storage path:

```txt
~/.pointer/captures/region-<timestamp>.png
```

Do not rely on `/tmp` for replayable captures.

### Auto Mode

Flow:

```txt
try text capture
  ↓ if text exists
return text context
  ↓ else
prompt/trigger region capture
```

Auto mode should be explicit in UI:

```txt
No selected text found. Capture a region instead?
```

## macOS Implementation Strategy

### Phase 1 — Shell Bridges

Use Rust `Command` to run built-in OS tools:

| Capability | Command |
|---|---|
| Clipboard | `pbpaste` |
| Cursor | `osascript -e 'return (mouse location as text)'` |
| Active app | `osascript -e 'tell application "System Events" ...'` |
| Region | `screencapture -i -x <path>` |
| Full screenshot | `screencapture -x <path>` |

Pros:

- no native dependencies
- fast migration from Node
- easy to debug

Cons:

- Accessibility permissions may be required
- selected text is still clipboard-biased
- error output needs normalization

### Phase 2 — Native macOS APIs

Use Rust crates or Objective-C bindings for:

- CoreGraphics cursor location
- AppKit active app
- Accessibility selected text and focused element

This reduces shell overhead and improves reliability.

## Permissions

Context capture may require:

- Accessibility permission
- Screen Recording permission for screenshots
- Automation permission for System Events

Backend should detect failures and return structured errors:

```json
{
  "code": "MACOS_PERMISSION_REQUIRED",
  "message": "Pointer needs Screen Recording permission to capture regions.",
  "recoverable": true,
  "suggestedActions": ["Open Privacy Settings"]
}
```

## Privacy Rules

- Never capture full screen unless user requested it.
- Region capture must be user-initiated.
- Store captures locally.
- Show source and storage behavior in UI.
- Allow user to clear captures/history.

## Context Truncation

Provider prompts should truncate or summarize large selected text.

Recommended limits:

| Context | UI Preview | Provider Prompt |
|---|---:|---:|
| Selected text | 500 chars | 8,000–16,000 chars depending provider |
| Clipboard | 500 chars | 8,000 chars |
| App metadata | full | full |
| Image path | full path | provider-specific |

## Edge Cases

| Case | Backend Behavior |
|---|---|
| Empty clipboard | return `source: none`, no crash |
| User cancels region | return cancelled result |
| `screencapture` times out | structured timeout error |
| `osascript` blocked | active app unknown + warning |
| Huge clipboard | truncate for prompt, preserve full local capture if safe |
| Binary clipboard | ignore as text, offer region capture |

## Acceptance Criteria

- Text capture does not crash when clipboard is empty.
- Region capture cancellation is clean.
- Captured source is accurately labeled.
- UI can show warnings from context capture.
- Captures are replayable after restart.
