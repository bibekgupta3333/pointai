# How to Invoke Pointer Agent

There are 7 ways to invoke Pointer Agent, from right-click menus to global hotkeys with screen region capture. See [`design/modes-investigation.md`](../design/modes-investigation.md) for the full mode taxonomy and [`provider-scaffold.md`](provider-scaffold.md) for attaching any AI provider.

---

## 1. Hotkey Invocation (Fastest — Text & Screen Region)

**The fastest way to invoke Pointer:** assign a keyboard shortcut and use it anywhere. Two modes:

| Mode | What it does | Suggested Hotkey |
|---|---|---|
| **Ask Pointer** | Select text → hotkey → Pointer analyzes selected text in context | `Option+Shift+P` |
| **Explain Region** | Hotkey → drag rectangle on screen → Pointer saves the screenshot for vision analysis | `Option+Shift+R` |
| **Quick Capture** | Hotkey → drag → silently saves region screenshot path | `Option+Shift+C` |

### Install

```bash
# Install all 3 hotkey services
bash scripts/install-hotkeys.sh
```

Then assign shortcuts:
1. Open **System Settings → Keyboard → Keyboard Shortcuts → Services**
2. Find the services under **Text** (Ask Pointer) and **General** (Explain Region, Quick Capture)
3. Assign your preferred shortcuts

### Usage: Text Mode

```
1. Select any text in any app (browser, terminal, IDE, AWS console, Slack)
2. Press Option+Shift+P
                     ↓
   A terminal opens showing:
   - Active app and cursor X/Y position
   - Selected text
   - Ready for further commands
```

### Usage: Region Mode

```
1. Press Option+Shift+R anywhere
                     ↓
   Screen dims, crosshair cursor appears
                     ↓
2. Drag a rectangle around the area of interest
   (e.g., a CloudWatch graph, a dashboard widget, an error dialog)
                     ↓
3. Terminal opens with:
     ⚡ Pointer Select
   ──────────────────────────────────
   App:    Google Chrome
   Mouse:  842, 533
   Mode:   Region capture (drag to select area)
   ──────────────────────────────────
   Region saved: /tmp/pointer-region-1712345678.png

   Send this image to an agent for vision analysis:
     opencode pointer "analyze this screenshot"
```

**Concrete example — region mode in AWS console:**
```
You see a red CloudWatch graph spike.
  → Option+Shift+R
  → Drag rectangle around the graph
  → Terminal opens with image path
  → opencode pointer "what does this CloudWatch spike indicate?"
  → Agent sees the chart, reads axis labels, identifies the anomaly
```

**How it works:** The installer creates 3 macOS Service workflows in `~/Library/Services/`. The region mode uses `screencapture -i` for interactive selection — the same tool macOS uses for screenshot mode. The selector script (`agent/pointer-select.js`) auto-detects whether text is selected or falls back to region capture.

**Best for:** The fastest path to Pointer — no mouse menu, just keyboard. Region mode is unique — no other AI tool lets you drag-select a screen area for analysis.

---

## 2. Floating Conversation Panel (ChatGPT-Style Side Panel)

**The persistent panel:** select anything on screen → hotkey → conversation with AI in a floating panel docked to any screen edge. Like ChatGPT, but it already knows what you're looking at.

| Mode | What it does | Hotkey |
|---|---|---|
| **Drawer Text** | Select text → hotkey → conversation panel opens with your context | `Option+Shift+D` |
| **Drawer Region** | Hotkey → drag area → conversation panel opens with the image | `Option+Shift+R` |
| **Drawer Codex** | Same but uses Codex CLI instead of opencode | `Option+Shift+X` |
| **Replay Drawer** | Re-opens last conversation from cache | `Option+Shift+L` |

### Install

```bash
# Install all 7 hotkey services
bash scripts/install-hotkeys.sh
```

Then assign shortcuts in **System Settings → Keyboard → Keyboard Shortcuts → Services**.

### Usage: Text Mode

```
1. See anything interesting on screen (error, chat message, code, article)
2. Select the text
3. Press Option+Shift+D
                      ↓
   Context captured (app, text, cursor position)
                      ↓
   Drawer opens immediately with orange pulsing border
   and spinner — "Processing via opencode..."
                      ↓
   AI agent processes it
                      ↓
   Drawer updates with green border, flashes 3×
   3 beeps play — result ready
                      ↓
   Floating conversation panel:
   ┌──────────────────────────────────────────────┐
   │  Pointer Conversation                [x]     │
   ├──────────────────────────────────────────────┤
   │  App: Chrome  (842, 533)                     │
   │  Selected: "AccessDeniedException"           │
   ├──────────────────────────────────────────────┤
   │                                              │
   │  You: explain this error                     │
   │                                              │
   │  AI: This error means your IAM role...       │
   │       To fix: aws iam put-role-policy ...    │
   │                                              │
   │  You: [type follow-up...]                    │
   ├──────────────────────────────────────────────┤
   │  [Ask]   [New Selection]   [Dock: ▾]        │
   └──────────────────────────────────────────────┘
```

You can **dock the panel to any screen edge** (left, right, top, bottom) by dragging or configuring the position. The conversation stays open — you can ask follow-ups, select new context, or keep working in your main app.

### Usage: Region Mode

```
1. See something visual (chart, screenshot, dialog, design)
2. Press Option+Shift+R
3. Drag a rectangle around it
4. Conversation panel opens with the image and your question
   → "What does this chart show?"
   → "Translate this dialog"
   → "Review this design"
```

### Usage: Replay

```
1. Press Option+Shift+L anytime
                      ↓
   Last conversation re-opens instantly
   (full history preserved from cache)
```

### How It Works

The drawer script (`agent/pointer-drawer.js`):
1. Captures desktop context via JXA (same as Desktop Service)
2. Optionally runs `screencapture -i` for region capture
3. Opens a processing drawer immediately (orange pulsing border, spinner)
4. Spawns `opencode pointer "query"` (or Codex) and captures the reply
5. Updates the drawer with the result (green border, flash animation)
6. Plays 3 system beeps to signal completion
7. Caches full conversation in `~/.pointer/drawer/`

**No server, no daemon, no ports.** The panel is a static HTML file — zero infrastructure.

**Best for:** Anyone who wants a ChatGPT-like experience that doesn't require copy-pasting or explaining context first.

---

## 3. Right-Click Context Menu (Selected Text)

Select text with your mouse → right-click → Services → Ask Pointer.

### Install

```bash
bash scripts/install-rightclick-service.sh
```

Then enable in **System Settings → Keyboard → Keyboard Shortcuts → Services → Text**.

### Usage

```
1. Select text anywhere
2. Right-click → Services → Ask Pointer
3. Terminal opens with context captured
```

**How it works:** Places a service in `~/Library/Services/AskPointer.workflow` that appears in any app's right-click menu when text is selected. Calls `node agent/pointer.js "explain: SELECTED_TEXT"`.

**Best for:** Mouse-centric workflow — natural discoverability.

---

## 4. Standalone CLI Agent (Quickest)

The CLI agent captures your current desktop context and runs shortcuts.

```bash
# Capture context + explain what you're looking at
node agent/pointer.js

# Explain something specific
node agent/pointer.js "explain this error"

# Run a shell command
node agent/pointer.js "cmd: kubectl get pods -n production"

# Open a URL
node agent/pointer.js "open: https://aws.amazon.com/console"

# Run a git command
node agent/pointer.js "git: log --oneline -5"
```

**What happens:**
1. Agent reads your active app + selected text via macOS Accessibility API
2. Prints context to terminal
3. Executes your shortcut (`cmd:`, `open:`, `git:`) or prompts with usage info

**Best for:** Quick one-off context capture or shortcuts without a full AI agent.

---

## 5. Via opencode Agent (Full Agentic Flow)

The `opencode.json` config defines a "pointer" agent with the Desktop service (core). Extensions are opt-in if your provider lacks built-in tools (see [`provider-scaffold.md`](provider-scaffold.md)).

```bash
# Activate the pointer agent
opencode pointer

# Now you can ask anything:
opencode pointer "explain this AWS error I'm looking at"
opencode pointer "fix this terminal issue"
opencode pointer "find code related to this Jira ticket"
```

**What happens:**
1. opencode starts the pointer agent with Claude Sonnet
2. Agent has access to the Desktop service (cursor context, selected text)
3. opencode's built-in terminal/git/filesystem tools are available automatically
4. Agent reads your context and replies in the conversation panel

**Config** ([`opencode.json`](../../opencode.json)) — only Desktop is core:

```json
{
  "mcp": {
    "desktop": {
      "type": "local",
      "command": ["node", "mcp/desktop/index.js"],
      "enabled": true
    }
  },
  "agents": {
    "pointer": {
      "model": "claude-sonnet-4-20250514",
      "tools": { "desktop": true },
      "instructions": "You are Pointer Agent..."
    }
  }
}
```

Terminal, Git, Browser, Filesystem are built into most providers. Add Cloud extension only if you need AWS/kubectl context.

**Best for:** Context-aware conversation. Select anything on screen → AI already knows what you're looking at.

---

## 6. Via MCP Client Configuration (Any AI Tool)

Attach Pointer's Desktop Service to any MCP-compatible client (Claude Code, Cursor, Cline, etc.). Only the Desktop service is core — everything else is an optional extension.

### Claude Code (Core: Desktop only)

```json
// ~/.claude/claude.json
{
  "mcpServers": {
    "pointer-desktop": {
      "command": "node",
      "args": ["/absolute/path/to/pointer/mcp/desktop/index.js"]
    }
  }
}
```

Claude Code already has built-in Terminal, Git, and Filesystem — no need to add Pointer's versions.

### Claude Code (With Extensions)

Only add extensions your provider lacks:

```json
{
  "mcpServers": {
    "pointer-desktop": {
      "command": "node",
      "args": ["/absolute/path/to/pointer/mcp/desktop/index.js"]
    },
    "pointer-cloud": {
      "command": "node",
      "args": ["/absolute/path/to/pointer/extensions/cloud/index.js"]
    }
  }
}
```

Cloud (AWS/kubectl) is the extension no provider has built-in.

### Cursor

```json
// .cursor/mcp.json
{
  "mcpServers": {
    "pointer-desktop": {
      "type": "stdio",
      "command": "node",
      "args": ["/absolute/path/to/pointer/mcp/desktop/index.js"]
    }
  }
}
```

### Any MCP Client

```json
{
  "mcpServers": {
    "pointer-desktop": {
      "command": "node",
      "args": ["/path/to/pointer/mcp/desktop/index.js"]
    }
  }
}
```

For extensions, see `extensions/manifest.json` — add what your provider doesn't have built-in.

**Important:** Use absolute paths. The MCP server process's CWD may not be the project directory.

**Best for:** Adding cursor awareness to your existing AI workflow without switching tools.

---

## 7. Direct Tool Invocation (Programmatic)

Each MCP server is a standalone Node.js process that speaks JSON-RPC 2.0 over stdio. Call tools directly from any language:

```bash
# Shell
printf '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_mouse_position","arguments":{}}}\n' | node mcp/desktop/index.js
```

```javascript
// Node.js
import { spawnSync } from "child_process";
const proc = spawnSync("node", ["mcp/desktop/index.js"], {
  input: JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/call",params:{name:"get_cursor_context",arguments:{}}})+"\n",
  encoding: "utf-8", timeout: 10000
});
console.log(JSON.parse(proc.stdout.trim()));
```

```python
# Python
import subprocess, json
payload = {"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_cursor_context","arguments":{}}}
proc = subprocess.run(["node","mcp/desktop/index.js"], input=json.dumps(payload)+"\n", capture_output=True, text=True, timeout=10)
print(json.loads(proc.stdout.strip()))
```

**Best for:** Custom scripts, CI pipelines, or non-MCP agent frameworks.

---

## Which Invocation Method to Use

| Method | Setup Time | AI Agent | Best For |
|---|---|---|---|
| **Drawer hotkey** (`Option+Shift+D/R`) | ~30s | Yes | Result appears at cursor — no terminal hunting |
| **Hotkey + region** (`Option+Shift+E`) | ~30s | No | Drag-select any screen area for vision analysis — unique to Pointer |
| **Hotkey + text** (`Option+Shift+P`) | ~30s | No | Fastest path — select text, press keys, done |
| Right-click (Services menu) | ~30s | No | Mouse-centered workflow, discoverable |
| CLI agent (`node agent/pointer.js`) | None | No | Quick context peek, shell/git shortcuts |
| opencode agent (`opencode pointer`) | Config exists | Yes (Claude) | Context-aware conversation — select anything, ask AI |
| MCP client config | 3 lines | Yes (any) | Cursor awareness in existing AI workflow |
| Direct tool invocation | None | No | Custom scripts, programmatic access |

Extensions (terminal, browser, git, cloud, filesystem) are available in `extensions/` — enable them if your provider lacks built-in tools (see [`provider-scaffold.md`](provider-scaffold.md)).

---

## Quick Start (All Methods)

```bash
# 0. Drawer + hotkeys — install all 7 services with one command:
bash scripts/install-hotkeys.sh
# Then:  Option+Shift+D → selected text → floating drawer at cursor
#        Option+Shift+R → drag area → floating drawer with image
#        Option+Shift+L → re-open last drawer result

# 1. Right-click — select text, right-click → Services → Ask Pointer
bash scripts/install-rightclick-service.sh

# 2. Drawer CLI — capture context and show result in floating panel
node agent/pointer-drawer.js --text     # selected text → agent → drawer
node agent/pointer-drawer.js --region   # drag area → agent → drawer
node agent/pointer-drawer.js --replay   # re-open last result

# 3. Dual-mode selector (auto-detect text or region):
node agent/pointer-select.js --text
node agent/pointer-select.js --region
node agent/pointer-select.js --clipboard

# 4. Buffer — check temp storage usage
node agent/pointer-buffer.js --stats     # show buffer usage
node agent/pointer-buffer.js --clear     # empty the buffer

# 5. Quick CLI — see what's under your cursor
node agent/pointer.js

# 6. Test a specific MCP tool call
printf '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_mouse_position","arguments":{}}}\n' | node mcp/desktop/index.js | jq

# 7. Full agent (only needs Desktop service — rest are provider-built-in)
opencode pointer "what am I looking at?"

# 8. Attach to Claude Code (add to claude.json — Desktop only, extensions optional)
# See section on MCP client config above
```

## Expected Output

When everything works, `get_cursor_context()` returns:

```json
{
  "cursorX": 842,
  "cursorY": 533,
  "activeApp": "Google Chrome",
  "bundleID": "com.google.Chrome",
  "selectedText": "AccessDeniedException: User is not authorized",
  "timestamp": "2026-05-20T14:30:00.000Z"
}
```

And `get_mouse_position()` returns just the coordinates:

```json
{ "x": 842, "y": 533 }
```

If Accessibility permissions aren't granted, you'll see an error. Grant Pointer access in **System Settings → Privacy & Security → Accessibility**.

---

## Examples

Quick scenarios showing what's possible. Desktop Service is the only core tool; Terminal/Browser/Git/Cloud are optional extensions (most providers have them built-in).

### 1. Chat message → draft reply
Select a Slack message → `Option+Shift+D` → "Help me draft a reply" → panel shows a draft. One tool call: `get_cursor_context()`.

### 2. Error message → explanation + fix
Select an error in any app → `Option+Shift+D` → "Explain this error" → panel shows root cause + fix. Desktop captures the text, attached provider explains it.

### 3. Screen region → vision analysis
`Option+Shift+R` → drag a rectangle around a chart/dialog/code → panel opens with the image and AI analysis.

### 4. AWS error → fix command (needs Cloud extension)
Select `AccessDeniedException` in the AWS console → `Option+Shift+D` → agent calls `explain_aws_error()` + `aws_generate_cli()` → panel shows the exact IAM command to run.

### 5. Terminal error → auto-fix (needs Terminal extension)
Select `EACCES: permission denied` in terminal → agent calls `explain_error()` + `get_cwd()` + `run_command()` → fixes the npm permission issue without sudo.

### 6. Git merge conflict → resolution (needs Git extension)
Select the conflict message → agent calls `git_status()` + `git_diff()` + `git_log()` → panel shows context for each side's changes and suggests a resolution.

### 7. Web page → summary (needs Browser extension)
Agent calls `get_current_url()` + `get_page_text()` → panel shows page title, sections, and key takeaways.

### 8. Jira ticket → code context (needs Git extension)
Select a ticket description → agent calls `search_code()` + `git_log()` → panel shows relevant files, recent commits, and suggested approaches.

---

## Uninstall

```bash
# Remove all Pointer services
for s in PointerDrawerText PointerDrawerRegion PointerDrawerCodex \
         PointerReplayDrawer AskPointer ExplainRegion QuickCapture; do
  rm -rf "$HOME/Library/Services/$s.workflow"
done
/System/Library/CoreServices/pbs -flush

# Remove cached drawer + buffer data
rm -rf ~/.pointer/drawer
rm -rf ~/.pointer/buffer
```
