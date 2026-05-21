# Pointer Agent

Not an AI. A **context pipe** + **visual shell**. Attach an AI provider (opencode, Claude Code, Codex) to power the conversation.

## In 10 Seconds

```
1. See anything on screen (error, chat, code, chart, dialog)
2. Select it
3. Press Option+Shift+D
4. Conversation panel opens at screen edge
5. Desktop context is sent to the attached AI provider
6. Provider's reply appears in the panel
7. Keep chatting — follow-ups, dock it anywhere, keep working
```

## What Pointer Actually Is

```
┌──────────┐    ┌──────────────────┐    ┌──────────────┐
│ Desktop   │    │  AI Provider     │    │ Conversation  │
│ Service   │───▶│  (opencode /     │───▶│ Panel         │
│(captures  │    │   Claude Code /  │    │ (visual shell)│
│ context)  │    │   Codex)         │    │               │
└──────────┘    └──────────────────┘    └──────────────┘
```

- **Desktop Service** (10 tools) — captures cursor, selected text, screen regions via macOS Accessibility API
- **Conversation Panel** — floating HTML overlay. The provider's chat lives here. Dock to any screen edge.
- **Pointer does zero AI.** The attached provider powers everything.

## Quick Start

```bash
# Install hotkey services
bash scripts/install-hotkeys.sh

# Then select text anywhere → press Option+Shift+D
# Panel opens with desktop context → provider replies
```

| Service | Hotkey | What it does |
|---|---|---|
| Pointer Drawer | `Option+Shift+D` | Captures context → sends to provider → shows reply in panel |
| Drawer Region | `Option+Shift+R` | Drag area → sends to provider → panel shows analysis |
| Replay Drawer | `Option+Shift+L` | Re-open last conversation |

## Requirements

- macOS Sonoma+ · Node.js 22+ · An AI provider (opencode, Claude Code, Codex)
- No daemon, no ports, no cloud service. Pointer runs locally.

---

## Doc Index

### User Guides

| Doc | What it covers |
|---|---|
| `user/why-pointer-exists.md` | Motivation, problem, and vision |
| `user/how-it-works.md` | Architecture overview, tools, safety model, project structure |
| `user/how-to-invoke.md` | All 7 invocation methods + 8 quick examples |
| `user/provider-scaffold.md` | Provider abstraction — attaching any AI backend |

### Design Docs

| Doc | What it covers |
|---|---|
| `design/system-design-wbs.md` | **Current.** Tauri-based system architecture, mermaid diagrams, WBS for implementation (~10 hrs) |
| `design/low-level-design.md` | Superseded by Tauri decision. Swift + WKWebView LLD (for reference) |

### Decision Records

| Doc | What it covers | Verdict |
|---|---|---|
| `design/swift-vs-tauri-comparison.md` | Head-to-head: Swift WKWebView vs Tauri v2 | **Tauri wins** for cross-platform + dev tooling |
| `design/three-blind-spots.md` | AI pointing back at screen, privacy as moat, Tool vs Layer architecture | Tool (not Layer) |

### Design Investigations (Historical)

| Doc | What it covers |
|---|---|
| `design/architecture-investigation.md` | Provider emulation paths, context capture, IPC patterns, panel positioning, lifecycle |
| `design/modes-investigation.md` | Mode design space — drawer, quick, clipboard, inline, terminal, buffer |
| `design/out-of-the-box.md` | Blind spots and unaddressed opportunities |

### Planning

| Doc | What it covers |
|---|---|
| `planning/engineering-plan.md` | Cross-platform implementation plan + timeline |

### Diagram Index

| Diagram | Location | Shows |
|---|---|---|
| System Architecture | `design/system-design-wbs.md` | Full system: hotkeys → agent → MCP → Tauri panel → AI provider with file-based IPC |
| Data Flow (Sequence) | `design/system-design-wbs.md` | Hotkey press → context capture → panel spawn → streaming response → follow-up → close |
| Component Interaction | `design/system-design-wbs.md` | File-based IPC pattern with writer/reader/file roles |
| Deployment | `design/system-design-wbs.md` | Dev → build pipeline → install in Pointer tree |
