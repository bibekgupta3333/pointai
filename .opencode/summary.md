## Goal
- Build a **context pipe** + **visual shell**: Desktop Service captures what's on your screen; Conversation Panel shows the attached AI provider's conversation at the screen edge. Pointer itself does zero AI.

## Constraints & Preferences
- Open source / research project, not a startup
- **Pointer is not AI.** It captures desktop context (Desktop Service) and provides a visual panel (Conversation Panel). The AI provider (opencode, Claude Code, Codex) powers everything.
- Attaches to any MCP-compatible provider
- **Core = Desktop Service + Conversation Panel.** Terminal/Git/Browser/Cloud/Filesystem are optional extensions — most providers bundle them
- macOS-first via Accessibility API (JXA/AppleScript)
- Safety by design — risk levels, blocked patterns, approval gates
- Hotkey invocation for selected text and screen region capture

## Architecture

```
Desktop Service  →  AI Provider (opencode/Claude Code/Codex)  →  Conversation Panel
(captures context)     (does the AI)                              (visual shell at screen edge)
```

## Progress
### Done
- Full project scaffold: `package.json`, `opencode.json`, `.gitignore`
- Shared MCP framework: `mcp/mcp-utils.js` — JSON-RPC 2.0 server base
- **Core: Desktop Service** — `mcp/desktop/index.js`, 10 tools (get_cursor_context with X/Y, get_mouse_position, capture_region, get_active_app, get_selected_text, screenshot, click, type_text, press_keys, get_accessibility_info). JXA via `spawnSync("osascript", ["-l", "JavaScript", "-"], {input: script})`
- **Core: Conversation Panel** — `agent/pointer-drawer.js` — visual shell that attaches to a provider. Captures context, sends to provider, displays reply in HTML panel docked to screen edge. Self-contained, no server/daemon/ports
- **Core: Dual-mode selector** — `agent/pointer-select.js` — auto-detects text or region
- **Core: Standalone CLI agent** — `agent/pointer.js`
- **Core: macOS hotkeys** — `scripts/install-hotkeys.sh`, 7 services
- **Core: Right-click service** — `scripts/install-rightclick-service.sh`
- **Core: `opencode.json`** — Desktop only; instructions clarify Pointer is context pipe + visual shell

- **Extensions scaffold** — `extensions/` directory with README + `manifest.json` registry of 5 optional extensions (Terminal, Browser, Git, Cloud, Filesystem). Moved from `mcp/` to `extensions/` to clarify they're optional add-ons, not core

- 4 docs in `docs/` (all updated for "Pointer is not AI — it's context pipe + visual shell"):
  - `README.md` — simplified to core concept
  - `why-pointer-exists.md` — motivation
  - `how-it-works.md` — architecture: Desktop Service → Provider → Conversation Panel. Pointer does no AI. Panel attaches to provider
  - `how-to-invoke.md` — all 7 invocation methods

### In Progress
- (none)

### Blocked
- (none)

## Key Decisions
- **Pointer is not AI.** It captures context (Desktop Service) and shows the conversation (Panel). The provider does everything else
- `spawnSync` with stdin pipe for JXA — avoids JSON.stringify escape corruption
- No central orchestrator — each service is independent; the provider handles orchestration
- JXA/AppleScript over Swift — no compilation, runs via osascript
- Blocked patterns over allowlists — safer default for extensions
- MCP over stdio, not HTTP — zero setup, no ports, no daemon
- Extensions are optional — most providers bundle Terminal/Git/Filesystem. Cloud (AWS/kubectl) is the one no provider has

## Phase Workflow (Tauri Panel)
The conversation panel is being rebuilt as a native Tauri app. The work is split into 7 phases with auto-verification gates.

### Lifecycle (for agents)
```
bash scripts/phase.sh start <N>     # Start phase N
  → implement the phase
  → verify manually or let agent verify
bash scripts/phase.sh done <N>      # Verify gate N → if pass, advance to N+1
bash scripts/phase.sh status        # Show progress
bash scripts/phase.sh verify <N>    # Run verification without advancing
```

### Current Phase
Checked via `bash scripts/phase.sh status`. Always run this first to know where to pick up work. After completing implementation for the current phase, run `bash scripts/phase.sh done <N>` which auto-runs `scripts/verify-panel.sh <N>` and reports pass/fail.

### Phases
| # | Phase | Gate auto-check |
|---|-------|-----------------|
| 0 | Scaffold | file structure, cargo check, deps |
| 1 | Rust Backend | compile, window behavior, commands |
| 2 | Frontend | render, auto-reload, edges |
| 3 | Configuration | valid JSON, build succeeds |
| 4 | Agent Integration | spawn, path alignment, fallback |
| 5 | Build & Package | release binary, size, gitignore |
| 6 | Integration Testing | full end-to-end with hotkeys |

### Important
- Do NOT skip gates. Each phase requires verification before the next starts.
- If `done` fails, fix the reported issues and re-run `bash scripts/phase.sh done <N>`.
- Visual checks (frameless, transparency) require a human to confirm — prompt the user.

## Next Steps
- Phase 0 (Scaffold) — set up Tauri project, strip boilerplate
- Phase 1 (Rust Backend) — implement lib.rs with window + commands
- Phase 2–6 follow sequentially after gates pass

## Critical Context
- **Core:** Desktop Service (10 tools) + Conversation Panel (HTML overlay at screen edge)
- **Pointer does zero AI.** The attached provider powers the conversation
- **Extensions:** Terminal (3), Browser (4), Git (6), Cloud (4), Filesystem — disabled by default
- Risk levels: L0 (read-only) to L4 (blocked)
- 7 macOS hotkey services: 3 drawer + replay + 3 terminal variants
- Extension manifest at `extensions/manifest.json`

## Relevant Files
- `/Users/bibekgupta/Downloads/projects/pointer/opencode.json` — core config (Desktop only)
- `/Users/bibekgupta/Downloads/projects/pointer/mcp/desktop/index.js` — 10 tools (CORE)
- `/Users/bibekgupta/Downloads/projects/pointer/mcp/mcp-utils.js` — shared framework
- `/Users/bibekgupta/Downloads/projects/pointer/agent/pointer-drawer.js` — conversation panel (CORE)
- `/Users/bibekgupta/Downloads/projects/pointer/agent/pointer.js` — CLI agent
- `/Users/bibekgupta/Downloads/projects/pointer/agent/pointer-select.js` — selector
- `/Users/bibekgupta/Downloads/projects/pointer/extensions/README.md` — extension system
- `/Users/bibekgupta/Downloads/projects/pointer/extensions/manifest.json` — extension registry
- `/Users/bibekgupta/Downloads/projects/pointer/extensions/terminal/index.js` — optional
- `/Users/bibekgupta/Downloads/projects/pointer/extensions/browser/index.js` — optional
- `/Users/bibekgupta/Downloads/projects/pointer/extensions/git/index.js` — optional
- `/Users/bibekgupta/Downloads/projects/pointer/extensions/cloud/index.js` — optional
- `/Users/bibekgupta/Downloads/projects/pointer/scripts/install-hotkeys.sh` — hotkey services
- `/Users/bibekgupta/Downloads/projects/pointer/scripts/install-rightclick-service.sh` — right-click
- `/Users/bibekgupta/Downloads/projects/pointer/docs/how-it-works.md` — architecture doc
- `/Users/bibekgupta/Downloads/projects/pointer/docs/README.md` — project overview
