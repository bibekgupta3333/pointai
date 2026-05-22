# Pointer Tauri Backend Implementation

Backend implementation plan for moving Pointer from a Node-driven drawer + thin Tauri panel into a robust **Tauri-native desktop backend**.

The goal is not to make Pointer an AI provider. The backend should remain a local orchestration layer:

```txt
Desktop context → Provider process → Panel rendering → Local history
```

## Design Documents

| Document | Purpose |
|---|---|
| [`01-backend-architecture.md`](01-backend-architecture.md) | Target Tauri backend architecture, responsibilities, module boundaries |
| [`02-tauri-command-api.md`](02-tauri-command-api.md) | Commands/events exposed between Rust and the webview |
| [`03-window-lifecycle.md`](03-window-lifecycle.md) | Floating panel window creation, positioning, docking, mini mode |
| [`04-context-capture.md`](04-context-capture.md) | Desktop context capture strategy through Rust shell bridges and future native APIs |
| [`05-provider-runtime.md`](05-provider-runtime.md) | opencode/Codex/Claude provider process management and streaming |
| [`06-storage-ipc.md`](06-storage-ipc.md) | Local storage, file IPC migration, conversation/session schema |
| [`07-security-permissions.md`](07-security-permissions.md) | Tauri capabilities, filesystem boundaries, command safety, privacy model |
| [`08-testing-observability.md`](08-testing-observability.md) | Backend test plan, diagnostics, logs, verification gates |
| [`09-implementation-roadmap.md`](09-implementation-roadmap.md) | Practical implementation phases from current codebase to target backend |

## Backend North Star

> The backend should make Pointer feel instant, reliable, local, and safe.

## Current State

Today:

- `src/agent/pointer-drawer.js` captures context, calls provider, writes HTML.
- `src-tauri/src/lib.rs` creates a floating window and exposes simple file read commands.
- `src/index.html` mounts the React panel app.
- `src/main.tsx` and `src/panel/*` poll `~/.pointer/drawer/drawer.html` as a compatibility payload.

Target:

- Tauri/Rust owns panel lifecycle, state, storage, and provider orchestration.
- React webview owns rendering and user interaction.
- Node scripts become compatibility shims or MCP/plugin processes.

## Guiding Constraints

- No daemon by default.
- No ports required.
- Everything local unless provider is external.
- Provider remains swappable.
- Desktop context capture is explicit and visible.
- Backend should degrade gracefully when permissions or providers are missing.
