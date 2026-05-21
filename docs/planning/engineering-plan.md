# Pointer — Engineering Plan

## The Two Blockers

### Blocker 1: Provider Emulation

The conversation panel needs to "attach to" an AI provider. But providers come in two forms — **terminal CLIs** (opencode, Claude Code, Codex) and **web UIs** (ChatGPT, Claude.ai, Gemini). Each needs a different attachment strategy.

```
Terminal path:  Spawn as child process → pipe stdin/stdout → panel renders output
Browser path:  Open in default browser → shared cookies (existing login) → context via URL/automation
```

**Simple solution (terminal):** Spawn the provider as a child process. Pipe user input + desktop context to the provider's stdin. Read stdout and display it.

```
Panel: User types "explain this error"
       → prepend desktop context
       → provider.stdin.write("Context: cursor at (842,533) on Chrome. Selected text: AccessDenied...")
       → provider.stdout.on('data') → render in panel
```

The panel doesn't emulate the provider. It just wraps stdin/stdout. The provider runs as a real subprocess.

### Blocker 2: Region Selection Overlay

When the user presses a region-capture hotkey, they need to see a crosshair + drag rectangle overlaid on screen.

**Simple solution:** Don't build one. Use the OS's built-in screenshot tool with interactive mode. Every OS has this.

| OS | Tool | How |
|---|---|---|
| macOS | `screencapture -i` | Built-in. Shows crosshair, saves to file. Already works. |
| Linux | `gnome-screenshot -a` or `maim -s` | Most distros have one. If not, prompt to install. |
| Windows | `SnippingTool.exe` or PowerShell | `Start-Process SnippingTool` or use `[Windows.UI.ViewManagement]` API |

These tools already handle the overlay, crosshair, drag rectangle, and multi-monitor. Zero code to write.

---

## Platform Strategy

Current blocker: JXA (JavaScript for Automation) only works on macOS.

**Simple solution:** Node.js feature detection per platform. No native modules, no compile step.

### Context Capture Per Platform

```javascript
function getCursorContext() {
  if (process.platform === 'darwin') {
    return jxaRead('System Events');  // existing code
  } else if (process.platform === 'win32') {
    return powershell(`Add-Type -AssemblyName System.Windows.Forms;
      [System.Windows.Forms.Cursor]::Position |
      Select-Object X, Y | ConvertTo-Json`);
  } else if (process.platform === 'linux') {
    return exec(`xdotool getmouselocation 2>/dev/null || wlr-randr 2>/dev/null`);
  }
}
```

Each call is a synchronous `exec()` or `spawnSync()` — same pattern as current JXA, just different shell commands.

### What Each Platform Provides

| Capability | macOS | Linux | Windows |
|---|---|---|---|
| Cursor position | `osascript -l JavaScript` | `xdotool` / `wlr-randr` | `System.Windows.Forms` via PowerShell |
| Selected text | Accessibility API via JXA | `xsel -o` / `wl-paste -p` | `[System.Windows.Forms.Clipboard]` via PowerShell |
| Active app | JXA `System Events` | `xdotool getactivewindow getwindowname` | Win32 `GetForegroundWindow()` via PowerShell |
| Screenshot | `screencapture` | `gnome-screenshot` / `maim` | `[System.Windows.Forms.Screen]` + GDI |
| Region capture | `screencapture -i` | `gnome-screenshot -a` | SnippingTool or PowerShell |
| Click/type | JXA `System Events` | `xdotool` | `user32.dll` via PowerShell |
| Filesystem | native | native | native |

**No native modules needed.** Everything is a shell command or PowerShell.

### What to Drop (or Make Optional Per Platform)

- **Click/type/press_keys** — hardest to make cross-platform. macOS has Accessibility API, Linux has `xdotool`, Windows needs Win32 interop. These can be optional tools that return "not supported on this platform" gracefully.
- **Browser service** — already works via AppleScript on macOS; Linux/Windows can use Playwright or CDP as optional extension

---

## Conversation Panel — Simplest Cross-Platform Approach

The current HTML-based panel is actually the right approach — it already works without any GUI framework. Three options ranked by simplicity:

### Option A: Local HTML in Browser (recommended — already works)

```
Drawer script:
1. Spawn provider as child process
2. Pipe context + user input to stdin
3. Read stdout as it arrives
4. Build HTML with the conversation so far
5. Open in default browser at configured position

Cross-platform: ✓ (browsers work everywhere)
Provider emulation: ✓ (stdin/stdout pipe)
Positioning: platform-specific (AppleScript on macOS, xdotool on Linux, PowerShell on Windows)
```

**Positioning per platform:**
```
macOS: osascript -e 'tell app "Chrome" to set bounds of window 1 to {x, y, w, h}'
Linux: wmctrl -i -r $WID -e 0,x,y,w,h
Windows: powershell Add-Type -AssemblyName UIAutomationClient; ...
```

### Option B: Terminal TUI (zero GUI deps)

Use `blessed` (Node.js terminal UI library). The conversation panel is a split terminal with a styled message area. Cross-platform by default (terminals exist everywhere).

```
┌───────────────────────────────────┐
│ Pointer Conversation              │
├───────────────────────────────────┤
│ You: explain this error           │
│ AI: This means your IAM role...   │
│     To fix: aws iam put-role...   │
│                                   │
│ You: what permissions do I need?  │
│ AI: You need iam:PassRole and...  │
├───────────────────────────────────┤
│ > type your follow-up...          │
└───────────────────────────────────┘
```

**Problem:** Can't position a terminal at a specific screen coordinate easily. Not a "floating panel."

### Option C: Tauri (cross-platform native window)

One Rust binary that opens a webview. The webview contains the conversation panel HTML + JS. The Rust side spawns the provider and pipes stdin/stdout to the webview via IPC.

```
┌── Tauri binary ──────────────────┐
│  ┌── Webview ──────────────────┐ │
│  │  Conversation Panel (HTML)   │ │
│  │  User types → IPC → Rust    │ │
│  └──────────────────────────────┘ │
│  ┌── Rust backend ─────────────┐  │
│  │  Spawn provider             │  │
│  │  Pipe stdin/stdout          │  │
│  │  Desktop Service (shell)    │  │
│  └──────────────────────────────┘  │
└────────────────────────────────────┘
```

**Single binary, ~3MB, no Chromium bundled.** Uses the system webview (WebKit on macOS/Linux, WebView2 on Windows). Cross-compile from one machine.

**Verdict:** Option A (local HTML) for now. Option C (Tauri) if we want a polished native window with positioning control.

---

## Implementation Plan

### Phase 1: Cross-platform Desktop Service (2–3 days)

Replace JXA-only calls with platform-adaptive shell commands.

```
mcp/desktop/
├── index.js             ← same entry point, no changes
├── platform.js          ← new: exports getContext(), getSelectedText(), etc.
├── darwin.js            ← existing JXA code, extracted
├── linux.js             ← xdotool / xsel / gnome-screenshot
└── win32.js             ← PowerShell Win32 interop
```

Each platform file exports the same interface. `platform.js` requires the right one based on `process.platform`.

**Key tools and their cross-platform equivalents:**

| Tool | macOS | Linux | Windows |
|---|---|---|---|
| get_cursor_context | JXA System Events | xdotool + xsel | PowerShell Win32 |
| get_mouse_position | JXA | xdotool getmouselocation | PowerShell Cursor::Position |
| capture_region | screencapture -i | gnome-screenshot -a | SnippingTool |
| screenshot | screencapture | gnome-screenshot | PowerShell Screen::Capture |
| get_active_app | JXA | xdotool getactivewindow | PowerShell GetForegroundWindow |
| get_selected_text | JXA | xsel -o | PowerShell Clipboard |
| click | JXA System Events | xdotool click | PowerShell user32 SendMessage |
| type_text | JXA | xdotool type | PowerShell SendKeys |
| get_accessibility_info | JXA | xdotool getwindowname | PowerShell GetWindowText |
| press_keys | JXA | xdotool key | PowerShell SendKeys |

**graceful fallback:** If xdotool isn't installed on Linux, return `{ error: "xdotool not found. Install: sudo apt install xdotool" }`. Don't crash.

### Phase 2a: Provider Emulation — Terminal Path (1 day)

The terminal path spawns the provider CLI as a child process and pipes stdin/stdout.

```
agent/pointer-drawer.js (terminal mode)

1. Detect available providers via PATH
2. Spawn provider:
   provider = spawn(providerCmd, providerArgs, { stdio: ['pipe', 'pipe', 'pipe'] })

3. On user input:
   context = getCursorContext()
   provider.stdin.write(context + "\n" + userMessage + "\n")

4. On stdout data:
   append to conversation buffer
   if provider is in session mode: detect prompt character (> , ▶ ) to know when response is done
   rebuild HTML
   write to ~/.pointer/drawer/last.html

5. On provider exit:
   save full conversation to cache
```

**Provider detection:**
```javascript
// Check PATH for available provider CLIs
import { execSync } from "child_process";

function findProvider() {
  const candidates = [
    { cmd: "opencode", args: ["pointer"] },
    { cmd: "claude", args: ["-p"] },
    { cmd: "codex", args: ["-p"] },
  ];
  for (const p of candidates) {
    try {
      execSync(`command -v ${p.cmd}`, { stdio: "ignore" });
      return p;
    } catch {}
  }
  throw new Error(
    "No AI provider found. Install opencode: npm install -g opencode"
  );
}
```

See [`provider-scaffold.md`](../user/provider-scaffold.md) for the full provider abstraction and configuration schema.

### Phase 2b: Provider Emulation — Browser Path (2 days)

For providers without a CLI (ChatGPT, Gemini) or when the user prefers the web UI (Claude.ai with projects/knowledge bases), open the provider in the user's default browser with shared cookies.

```
agent/pointer-drawer.js (browser mode)

1. Detect default browser
2. Open provider URL (e.g. https://chatgpt.com) in browser
   → User's existing login cookies are active (no auth setup needed)
   → All custom instructions, knowledge bases, saved conversations are available

3. Inject captured context into the chat input:
   a. Try URL prefill first (zero deps):
      open "https://chatgpt.com?q=" + encodeURIComponent(context)
   b. If prefill fails, use clipboard toast:
      "Context copied to clipboard — paste into the AI chat (Cmd+V)"
   c. If Playwright is available, use automation to type into the input field

4. Output: provider's own web UI. No Pointer panel needed — the browser tab is the panel.
   Optional: Pointer drawer shows a companion view with buffer/replay controls.
```

**Context injection methods:**

| Method | Zero deps? | Reliability | Notes |
|---|---|---|---|
| URL prefill | ✅ Yes | Low | `?q=` param works sometimes |
| Clipboard toast | ✅ Yes | Medium | User must paste manually |
| Playwright | ❌ 15MB dep | High | Types into chat input automatically |
| Bookmarklet | ✅ Yes | Medium | User installs once |

**When to use browser path:**
- Provider has no CLI (ChatGPT, Gemini)
- User wants their existing web UI with custom instructions, GPTs, knowledge bases
- User needs saved conversation history in the provider's own interface
- User wants a second opinion alongside their terminal provider

### Phase 2b: Temp Storage Buffer (1 day)

Already built: `agent/pointer-buffer.js` — auto-scaling buffer (100MB–1GB based on system RAM) with LRU eviction.

```
Buffer sizing:  totalmem() → <4GB=100MB, 4-8GB=200MB, 8-16GB=500MB, >16GB=1GB
Storage:        ~/.pointer/buffer/ as flat files + index.json
Eviction:       LRU — oldest accessed items deleted first when over limit
Integration:    Drawer stores region captures + conversation history in buffer
```

No database, no daemon, no dependencies. Flat file approach means zero startup cost.

### Phase 3: Conversation Panel Polish (2–3 days)

Build on top of existing HTML panel:

- **Conversation history** — append new messages to HTML, don't replace. Store full history in `~/.pointer/drawer/`.
- **Auto-refresh** — panel checks `~/.pointer/drawer/last.html` for changes via `setInterval` or `EventSource` (if we add a file-watching server — or just use a simple timer + `location.reload()`).
- **Input field** — add `<input>` or `<textarea>` at the bottom of the panel. User types, presses Enter, sends to provider.
- **New context button** — user can select new text/region without closing the panel. Hotkey sends new context to the same conversation.

### Phase 4: Cross-platform Invocation Scripts (1 day)

```
scripts/
├── install-hotkeys.sh       ← macOS (current)
├── install-hotkeys.ps1      ← Windows (PowerShell scheduled tasks or AutoHotkey)
├── install-gnome-shortcuts.sh ← Linux (gsettings for custom shortcuts)
└── install-rightclick-service.sh ← macOS (current)
```

---

### Phase 2c: Privacy Infrastructure (1 day)

Build the privacy layer that runs on every capture — no matter what provider or mode:

```
agent/
├── pointer-log.js        ← capture log (metadata-only, appends per capture)
├── pointer-privacy.js    ← CLI to manage privacy zones
mcp/desktop/privacy.js    ← filters context through privacy zones before it leaves
```

**Privacy zones** are checked in the Desktop Service before returning context to any provider. If a zone matches:
- App-level block → return `{ blocked: true, reason: "..." }`
- Content-level block → redact the matched text

**Capture log** appends a metadata-only entry to `~/.pointer/log/YYYY-MM-DD.jsonl` after every capture. No content, no screenshots. Purely "what did Pointer see, when, and in which app?"

See [`three-blind-spots.md`](../design/three-blind-spots.md#2-privacy-as-moat) for the full design.

---

## What NOT to Build

| Don't build | Instead |
|---|---|
| Custom native overlay for region selection | Use OS screenshot tools (`screencapture -i`, `gnome-screenshot -a`, SnippingTool) |
| A GUI framework like Electron for the panel | Use browser HTML (works everywhere) or terminal TUI |
| Platform-specific compiled modules | Use shell commands + PowerShell — zero compile step |
| A daemon or background service | MCP over stdio — spawn on demand, exit when done |
| Streaming/real-time provider output | Poll stdout, rebuild HTML. Streaming is polish, not MVP |
| Conversation persistence database | `~/.pointer/drawer/last-conversation.json` — flat file |

---

## Timeline

| Phase | What | Time |
|---|---|---|---|
| 0 | Platform abstraction layer (`platform.js`) | 1 day |
| 1 | Linux support (xdotool, xsel, gnome-screenshot) | 1 day |
| 2a | Windows support (PowerShell Win32, SnippingTool) | 1 day |
| 2b | Temp storage buffer (agent/pointer-buffer.js) | DONE |
| 2c | Privacy infrastructure (capture log, privacy zones, air-gap) | 1 day |
| 3a | Provider emulation — terminal path (spawn + stdin/stdout) | 1 day |
| 3b | Provider emulation — browser path (shared cookies, URL prefill, Playwright) | 2 days |
| 4 | Conversation panel polish (history, input, refresh, annotations) | 2 days |
| 5 | Cross-platform hotkey installers | 1 day |
| 6 | Testing on all 3 platforms | 1 day |
| **Total** | | **11 days** |

---

## Summary

| Blocker | Solution |
|---|---|
| Provider emulation — terminal | Spawn provider CLI as child process. Pipe stdin/stdout. Keep alive for session mode. |
| Provider emulation — browser | Open provider web UI in default browser with shared cookies. Inject context via URL prefill or Playwright automation. |
| Privacy | Capture log (metadata, no content) + privacy zones (app/window/content filters) + air-gap mode (local model) built before any provider integration. |
| Region selection overlay | Use OS built-in screenshot tools. They handle the crosshair + drag rectangle. |
| Cross-platform context | Shell commands + PowerShell. Same `spawnSync` pattern as current JXA. |
| Conversation panel | Browser HTML (already works) or provider's own web UI (browser path). No GUI framework needed. |
| Tool vs Layer | Tool is default (no daemon). Layer is opt-in. Hybrid middle-ground for temporal context. |
