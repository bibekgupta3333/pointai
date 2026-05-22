# 01 — Backend Architecture

## Purpose

The Tauri backend should be the reliable local runtime for Pointer. It coordinates desktop context, provider processes, conversation state, window lifecycle, and local storage.

Pointer should continue to do zero AI. It should orchestrate AI providers.

## Target Architecture

```txt
┌──────────────────────────────────────────────────────────┐
│                    Tauri Application                      │
│                                                          │
│  ┌──────────────────────┐     ┌──────────────────────┐   │
│  │ Webview Frontend     │◀──▶ │ Rust Command API      │   │
│  │ - panel UI           │     │ - invoke handlers     │   │
│  │ - composer           │     │ - event emitter       │   │
│  │ - rendered messages  │     └──────────┬───────────┘   │
│  └──────────────────────┘                │               │
│                                          │               │
│  ┌──────────────────────┐     ┌──────────▼───────────┐   │
│  │ Window Manager       │     │ Session Manager       │   │
│  │ - create panel       │     │ - active conversation │   │
│  │ - position/dock      │     │ - state transitions   │   │
│  │ - mini mode          │     │ - replay              │   │
│  └──────────────────────┘     └──────────┬───────────┘   │
│                                          │               │
│  ┌──────────────────────┐     ┌──────────▼───────────┐   │
│  │ Context Service      │     │ Provider Runtime      │   │
│  │ - cursor             │────▶│ - spawn provider      │   │
│  │ - selected text      │     │ - stream stdout       │   │
│  │ - active app         │     │ - timeout/cancel      │   │
│  │ - screenshot region  │     │ - provider adapters   │   │
│  └──────────────────────┘     └──────────┬───────────┘   │
│                                          │               │
│  ┌──────────────────────┐     ┌──────────▼───────────┐   │
│  │ Storage Service      │◀───▶│ Event Bus             │   │
│  │ - sessions           │     │ - state updates       │   │
│  │ - captures           │     │ - token chunks        │   │
│  │ - settings           │     │ - errors              │   │
│  └──────────────────────┘     └──────────────────────┘   │
└──────────────────────────────────────────────────────────┘
```

## Backend Responsibilities

| Area | Backend Owns | Frontend Owns |
|---|---|---|
| Window | create, size, position, always-on-top, close | UI controls requesting changes |
| Context | capture desktop info and screenshots | display captured context |
| Provider | spawn, stream, timeout, cancel | show thinking/stream/result states |
| Session | message history, replay, active state | render conversation, composer |
| Storage | local files, schema migration, cleanup | user-facing labels/actions |
| Security | path validation, command allowlist, permissions | visible privacy affordances |

## Proposed Rust Modules

```txt
src-tauri/src/
├── main.rs
├── lib.rs
├── commands.rs          # Tauri command registrations
├── window.rs            # panel creation/positioning/docking
├── session.rs           # conversation/session state machine
├── context/
│   ├── mod.rs
│   ├── macos.rs         # osascript/screencapture bridge first
│   ├── linux.rs         # future
│   └── windows.rs       # future
├── provider/
│   ├── mod.rs
│   ├── opencode.rs
│   ├── codex.rs
│   └── process.rs       # spawn/stream/timeout/cancel
├── storage.rs           # ~/.pointer layout, read/write JSON
├── security.rs          # path validation, allowlists
├── events.rs            # frontend event names/payloads
└── error.rs             # typed app errors
```

## State Machine

```txt
Idle
  ↓ capture_context
Capturing
  ↓ context_ok
ContextReady
  ↓ send_to_provider
Thinking
  ↓ chunk_received
Streaming
  ↓ provider_done
Complete
  ↘ provider_failed
Error
```

### State Rules

- Every state transition should emit an event to the frontend.
- `Thinking` must have timeout and cancel path.
- `Error` must preserve captured context.
- `Complete` must persist session before notifying UI.

## Data Flow — Text Invocation

```txt
Hotkey / CLI args
  ↓
Tauri app starts or existing app receives open request
  ↓
WindowManager opens panel near cursor
  ↓
ContextService captures active app + selected text
  ↓
SessionManager creates session
  ↓
Frontend receives context-ready event
  ↓
ProviderRuntime streams response
  ↓
Frontend receives token/result events
  ↓
StorageService saves session
```

## Data Flow — Follow-up

```txt
Frontend composer submit
  ↓ invoke(send_message)
SessionManager appends user message
  ↓
ProviderRuntime sends provider request with history/context
  ↓
Events stream assistant message chunks
  ↓
StorageService updates session
```

## Architectural Decisions

### Keep Provider Adapters Thin

Provider adapters should translate Pointer requests into provider-specific process calls. They should not own UI, storage, or business logic.

### Prefer Events for Long Work

Use `invoke` for commands that return quickly. Use events for provider streaming, context progress, and state changes.

### Keep File IPC During Migration

The current `drawer.html` mechanism is useful as fallback/debug output. Do not remove it until JSON/event rendering is stable.

## Success Criteria

- Panel opens instantly without waiting for provider.
- Provider output can stream into UI.
- Follow-ups do not spawn duplicate panels.
- Replay works even after app restart.
- Missing permissions/providers show recoverable errors.
- Node drawer script can be retired or reduced to a launcher shim.
