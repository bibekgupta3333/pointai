## Goal
- Build a **context pipe** + **visual shell**: Desktop Service captures what's on your screen; Conversation Panel shows the attached AI provider's conversation at the screen edge. Pointer itself does zero AI.

## Constraints & Preferences
- Open source / research project, not a startup
- **Pointer is not AI.** It captures desktop context (Desktop Service) and provides a visual panel (Conversation Panel). The AI provider (opencode, Claude Code, Codex) powers everything.
- Attaches to any MCP-compatible provider
- **Core = Desktop Service + Conversation Panel.** Terminal/Git/Browser/Cloud/Filesystem are optional extensions — most providers bundle them
- macOS-first via Accessibility API (Python/Quartz, replaced broken JXA)
- Safety by design — risk levels, blocked patterns, approval gates
- Hotkey invocation for selected text and screen region capture via skhd

## Architecture

```
Desktop Service  →  AI Provider (opencode/Claude Code/Codex)  →  Conversation Panel
(captures context)     (does the AI)                              (visual shell at screen edge)
```

## Project Structure
```
src/
  index.html                    — Panel frontend (glass UI, polling loop)
  agent/
    pointer-drawer.js           — Main agent: capture → query → panel
    pointer.js                  — Standalone CLI agent
    pointer-select.js           — Dual-mode text/region selector
    pointer-buffer.js           — LRU context buffer
  mcp/
    mcp-utils.js                — Shared MCP server framework (JSON-RPC 2.0)
    desktop/
      index.js                  — Desktop Service: 10 MCP tools (context capture)
  extensions/
    manifest.json               — Extension registry (5 extensions)
    README.md                   — Extension docs
    browser/index.js            — Browser control (Chrome/Safari)
    cloud/index.js              — AWS/kubectl with safety blocks
    git/index.js                — Git operations
    terminal/index.js           — Safe shell execution
scripts/
  install.sh                    — Unified installer (build + copy + hotkeys + skhd)
  install-hotkeys.sh            — 7 macOS Automator hotkey services
  install-rightclick-service.sh — Right-click context menu
  phase.sh                      — Phase workflow orchestrator
  verify-panel.sh               — Gate verification engine
panel/
  pointer-panel.app             — Built Tauri binary (~7.9MB)
src-tauri/                      — Tauri/Rust backend (window + check_mtime + read_file)
docs/                           — Design docs, user guides, planning
```

## Progress
### Done
- All source code organized under `src/`
- JXA fully migrated to Python/Quartz (macOS 26 compatibility)
- Shared MCP framework: `src/mcp/mcp-utils.js` — JSON-RPC 2.0 server base
- **Desktop Service** — `src/mcp/desktop/index.js`, 10 tools
- **Conversation Panel** — `src/agent/pointer-drawer.js`
- **Dual-mode selector** — `src/agent/pointer-select.js`
- **Standalone CLI agent** — `src/agent/pointer.js`
- **macOS hotkeys** — 7 Automator services + skhd (v0.3.9, `alt+shift` prefix)
- **Tauri Panel: All 7 phases complete** — Rust window, glass UI, agent integration, release build
- **Unified installer** — `scripts/install.sh` (build panel + hotkeys + skhd)
- **skhd config** — `~/.config/skhd/skhdrc` with `alt + shift - d/r/l/x`

### In Progress
- (none)

### Blocked
- skhd hotkeys debugged: `alt - shift - d` → `alt + shift - d` (fixed)

## Key Decisions
- **Pointer is not AI.** Zero AI — context pipe + visual shell only
- **Python/Quartz over JXA** — macOS 26 broke JXA System Events APIs
- **Tauri over Swift WKWebView** — cross-platform + DevTools outweigh smaller binary
- **File-based IPC** — Node.js writes HTML, Tauri panel polls via `check_mtime`/`read_file`
- **skhd over Automator Services** — automatic global hotkey binding
- **Blocked patterns over allowlists** — safer default for extensions
- **MCP over stdio, not HTTP** — zero setup, no ports, no daemon
- **Extensions are optional** — default-off, enable what your provider lacks

## Next Steps
- **All Tauri panel phases complete** ✅
- **Install:** `bash scripts/install.sh`
- **Usage:** `node src/agent/pointer-drawer.js --text`

## Relevant Files
- `opencode.json` — core config
- `scripts/install.sh` — unified installer
- `scripts/install-hotkeys.sh` — 7 macOS Automator hotkey services
- `scripts/install-rightclick-service.sh` — right-click context menu
- `scripts/phase.sh` — phase workflow orchestrator
- `scripts/verify-panel.sh` — gate verification engine
- `src/mcp/desktop/index.js` — 10 MCP tools (context capture)
- `src/mcp/mcp-utils.js` — shared MCP framework
- `src/agent/pointer-drawer.js` — main agent
- `src/agent/pointer.js` — CLI agent
- `src/agent/pointer-select.js` — selector
- `src/index.html` — panel frontend
- `src-tauri/Cargo.toml` — Rust deps
- `src-tauri/src/lib.rs` — Rust backend
- `src-tauri/tauri.conf.json` — Tauri config
- `src-tauri/capabilities/default.json` — permissions
- `panel/pointer-panel.app` — built Tauri binary
- `docs/design/system-design-wbs.md` — system architecture
- `docs/planning/multi-agent-workflow.md` — team roles, protocols
