---
name: pointer-extensions
description: Pointer extensions and MCP tools — Desktop Service (capture), git/cloud/browser/terminal extensions. The app framework is migrating from Tauri v2 to Electron monorepo, but MCP tools are independent and unaffected. Use when asked to "add MCP tool", "fix extension", "pointer capture", "desktop service", "pointer agent", "pointer drawer", or any task touching src/extensions/, src/mcp/, or src/agent/.
---

# Pointer Extensions & MCP Tools

Extensions are optional, default-off modules that provide extra capabilities to the AI provider. They run as MCP tools (JSON-RPC 2.0 over stdio).

> **Migration note**: The panel framework is migrating from Tauri v2 to Electron monorepo (see `docs/migration-tauri-to-electron.md`), but MCP tools at `src/mcp/` and extensions at `src/extensions/` are **independent and unaffected**. They remain unchanged through all 4 migration phases.

## Architecture

```
AI Provider (opencode)  ←→  MCP JSON-RPC 2.0  ←→  Desktop Service + Extensions
                            (stdio transport)      (src/mcp/, src/extensions/)
```

## Key Files

### MCP Framework

| File | Purpose |
|------|---------|
| `src/mcp/mcp-utils.js` | Shared JSON-RPC 2.0 server base class, tool registration, error handling |
| `src/mcp/desktop/index.js` | Desktop Service — 10 capture tools |

### Desktop Service Tools (`src/mcp/desktop/index.js`)

| Tool | Description |
|------|-------------|
| `capture_text_selection` | Get selected text from frontmost app via AX API |
| `capture_screen_region` | Capture rectangle screenshot |
| `capture_frontmost_window_info` | Get active app name, bundle ID, PID |
| `capture_clipboard_text` | Read clipboard text content |
| `capture_cursor_position` | Get mouse coordinates |
| `capture_screen_size` | Get display dimensions |
| `capture_focused_element` | Get focused UI element info via AX |
| `capture_all_windows` | List all open windows |
| `capture_monitor_layout` | Multi-monitor geometry |
| `capture_full_desktop` | Full screen screenshot |

### Agent Scripts

| File | Purpose |
|------|---------|
| `src/agent/pointer.js` | Standalone CLI agent — capture context and send to AI provider |
| `src/agent/pointer-drawer.js` | Main agent — capture → query provider → render panel output |
| `src/agent/pointer-select.js` | Dual-mode selector — text selection or screen region |
| `src/agent/pointer-buffer.js` | LRU context buffer for recent captures |

### Extensions (`src/extensions/`)

| File | Capability |
|------|------------|
| `browser/index.js` | Browser control — Chrome/Safari navigation, screenshots |
| `cloud/index.js` | AWS/kubectl with safety blocks and approval gates |
| `git/index.js` | Git operations — stage, commit, branch, log |
| `terminal/index.js` | Safe shell execution with command validation |
| `manifest.json` | Extension registry (5 extensions) |
| `README.md` | Extension authoring guide |

## MCP Tool Pattern

```javascript
// src/mcp/mcp-utils.js provides Server base class
class Server {
  registerTool(name, schema, handler)  // schema: { name, description, inputSchema }
  handleRequest(request)               // JSON-RPC dispatch
  start()                              // stdio read loop
}

// Tool handler receives: { params: { name, arguments } }
// Returns: { toolResult: { content: [{ type: "text", text: "..." }] } }
```

### Adding a New MCP Tool

1. Pick the right file: `src/mcp/desktop/index.js` for capture tools, or create a new extension in `src/extensions/`
2. Register the tool in the extensions manifest if adding a new extension
3. Follow the schema pattern: `{ name, description, inputSchema: { type: "object", properties: {} } }`
4. Handler returns `{ toolResult: { content: [{ type: "text", text: result }] } }`

## File-based IPC (Panel Integration)

The agent writes results to `~/.pointer/drawer/last-result.json`. The Tauri panel polls via:
- `check_mtime(path)` — check file modification time
- `read_file(path)` — read file content

This avoids needing HTTP or WebSocket for agent-to-panel communication.

## Safety Design

- **Risk levels**: Each tool has a risk level (low/medium/high)
- **Blocked patterns**: Configured per-tool to prevent dangerous operations
- **Approval gates**: High-risk operations require user confirmation
- **Redaction patterns**: PII/secrets detection (configurable in settings)
- **Extensions are default-off**: Enable only what your provider lacks

## Hotkeys (skhd)

| Hotkey | Action |
|--------|--------|
| `alt + shift - d` | Open drawer (full panel) |
| `alt + shift - r` | Capture screen region |
| `alt + shift - l` | Look up selected text |
| `alt + shift - x` | Execute clipboard content |

Configured in `~/.config/skhd/skhdrc`. Alternative: `scripts/install-hotkeys.sh` (7 Automator services).
