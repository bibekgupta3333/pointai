# How Pointer Agent Works

## In One Sentence

Pointer is not an AI. It's a **context pipe** (captures what's on your screen) + **visual shell** (floating conversation panel). You attach an AI provider (opencode, Claude Code, Codex) to power the conversation.

## Architecture

```mermaid
graph TB
    User[You]

    subgraph "Pointer (Context Pipe + Shell)"
        Desktop[Desktop Service<br/>10 tools]
        Panel[Conversation Panel<br/>attached to provider]
    end

    subgraph "Attached AI Provider"
        Provider[opencode / Claude Code / Codex]
    end

    subgraph "macOS"
        AX[Accessibility API]
    end

    User -->|1. select text or hotkey| Panel
    Panel -->|2. capture context| Desktop
    Desktop -->|3. read screen| AX
    Desktop -->|4. context| Provider
    Provider -->|5. AI reply| Panel
    Panel -->|6. display at screen edge| User
    User -->|7. type follow-up| Panel
    Panel -->|8. + context| Provider
```

**Key idea:** Pointer doesn't do AI. It captures desktop context and provides a visual panel. The attached AI provider (opencode, Claude Code, Codex) powers the actual conversation. The panel is where the provider's chat lives — like a custom frontend for the provider.

## What Pointer Actually Is

```
┌──────────────────────────────────────────────────┐
│                   Pointer                         │
│                                                    │
│  ┌─────────────────────────┐  ┌─────────────────┐ │
│  │  Desktop Service        │  │  Panel           │ │
│  │  (context capture)      │  │  (visual shell)  │ │
│  │                         │  │                  │ │
│  │  • cursor X/Y           │  │  You: explain    │ │
│  │  • selected text        │  │  AI: here's the  │ │
│  │  • screen region        │  │  fix...          │ │
│  │  • active app           │  │                  │ │
│  └──────────┬──────────────┘  └────────┬─────────┘ │
│             │                          │           │
└─────────────┼──────────────────────────┼───────────┘
              │                          │
              │     ┌──────────────────┐ │
              └────▶│  AI Provider      │◀┘
                    │  (does the AI)    │
                    └──────────────────┘
```

**Pointer captures context. The provider does AI. The panel shows the conversation.**

## Core: Desktop Service

Captures desktop context via macOS Accessibility API. This is the only MCP service Pointer needs.

| Tool | What it does | Risk |
|---|---|---|
| `get_cursor_context` | Active app, cursor X/Y, selected text | L0 |
| `get_mouse_position` | Cursor X/Y coordinates | L0 |
| `get_active_app` | Frontmost app name + bundle ID | L0 |
| `get_selected_text` | Currently highlighted text | L0 |
| `get_accessibility_info` | Window title, focused UI element | L0 |
| `screenshot` | Full screen, window, or region | L1 |
| `capture_region` | Interactive: drag to select area | L1 |
| `click` | Click at screen coordinates | L2 |
| `type_text` | Type at cursor position | L1 |
| `press_keys` | Press keyboard shortcut | L1 |

**How it works:** JXA (JavaScript for Automation) via `osascript` — built into macOS.

## Core: Conversation Panel

The panel is not AI. It's a **visual shell** that attaches to a provider:

```
Hotkey → context captured → panel opens with orange pulsing border + spinner
                             → sent to provider → panel updates with green border
                             → 3 beeps → you keep chatting
                              (follow-ups, new context, etc.)
```

- **Attachable to any provider** — opencode, Claude Code, Codex, or any MCP client
- **Dockable to any screen edge** — left, right, top, bottom, or at cursor
- **Visual feedback** — orange pulsing border + spinner while processing, green border + flash on completion
- **Audible alert** — 3 system beeps when result is ready
- **Conversation history** — full back-and-forth preserved
- **React/Tauri panel shell** — no server, no daemon, no ports; currently reads local drawer HTML as a compatibility payload
- **Cached** — last session saved in `~/.pointer/drawer/`

## How Context Flows

```mermaid
sequenceDiagram
    participant User
    participant Panel as Conversation Panel
    participant Desktop as Desktop Service
    participant Provider as AI Provider

    User->>Panel: select text + press hotkey
    Panel->>Desktop: get_cursor_context()
    Desktop-->>Panel: { app: "Chrome", cursor: 842x533, text: "..." }
    Panel-->>User: show processing (orange pulsing border + spinner)
    Panel->>Provider: context + user's question
    Provider-->>Panel: AI response
    Panel-->>User: show result (green border, flash, 3 beeps)

    User->>Panel: type follow-up question
    Panel->>Provider: follow-up + previous context
    Provider-->>Panel: AI response
    Panel-->>User: display in conversation
```

## Temp Storage Buffer

Captured context (selected text, screenshots, region captures, conversation history) is stored in an auto-scaling buffer at `~/.pointer/buffer/`.

| System RAM | Buffer Size | Eviction |
|---|---|---|
| < 4GB | 100MB | LRU — oldest items deleted first |
| 4–8GB | 200MB | LRU |
| 8–16GB | 500MB | LRU |
| > 16GB | 1GB | LRU |

The buffer is a flat directory with a JSON index. No database, no daemon. Check usage: `node src/agent/pointer-buffer.js --stats`.

## Safety Model

| Level | Definition | Examples | Approval |
|---|---|---|---|
| L0 | Read-only | Context capture, search, explain errors | None |
| L1 | Local safe action | Type text, open URL, screenshot | Inline |
| L2 | Reversible mutation | Run command, git commit, AWS CLI read | Ask user |
| L3 | External side effect | Deploy, submit form, cloud mutation | Explicit |
| L4 | Dangerous | rm -rf /, prod DB change, credential modify | Blocked |

## Protocol

Desktop Service speaks MCP (JSON-RPC 2.0 over stdin/stdout). The panel sends context to the provider however the provider expects it (stdin, arg, MCP, or file — see [`provider-scaffold.md`](provider-scaffold.md)).

The panel can operate in different modes (drawer, region, replay, follow-up, and future quick/clipboard/inline modes) depending on how you invoke it (see [`design/ui/04-interaction-flows.md`](../design/ui/04-interaction-flows.md)). Backend lifecycle and Tauri migration details are documented in [`architecture/backend-tauri/README.md`](../architecture/backend-tauri/README.md). Privacy architecture and the AI pointing-back feature are detailed in [`decisions/three-blind-spots.md`](../decisions/three-blind-spots.md).

## Project Structure

```
pointer/
├── opencode.json            ← Config (Desktop only; extensions opt-in)
├── mcp/
│   ├── mcp-utils.js         ← Shared JSON-RPC 2.0 server framework
│   └── desktop/index.js     ← 10 tools (context capture)
├── agent/
│   ├── pointer-buffer.js    ← Temp storage buffer (auto-scaled 100MB–1GB)
│   ├── pointer-drawer.js    ← Conversation panel (visual shell)
│   ├── pointer.js           ← Standalone CLI agent
│   └── pointer-select.js    ← Dual-mode selector
├── src/extensions/              ← Optional: enable if your provider lacks them
│   ├── README.md
│   ├── manifest.json
│   ├── terminal/index.js
│   ├── browser/index.js
│   ├── git/index.js
│   └── cloud/index.js
├── scripts/
│   ├── install-hotkeys.sh
│   └── install-rightclick-service.sh
└── docs/
```

## Requirements

- **macOS** (Sonoma or later) — for Accessibility API access
- **Node.js 22+** — runs Desktop Service
- **An AI provider** — opencode, Claude Code, Codex, or any MCP client

No daemon. No cloud service. No ports open. Everything runs locally. Pointer itself does zero AI — it just captures context and shows the conversation.
