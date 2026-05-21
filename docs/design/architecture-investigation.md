# Architecture Investigation

> Before building the cross-platform Pointer, explore the open questions around provider emulation, context capture, and conversation continuity.
>
> See [`provider-scaffold.md`](../user/provider-scaffold.md) for the provider abstraction that addresses §1 (Provider Emulation) and §5 (Provider Lifecycle) below.

The Tool vs Layer architecture decision is resolved in [`three-blind-spots.md`](three-blind-spots.md#3-architecture-fork--tool-vs-layer).

---

## 1. Provider Emulation — Two Paths

Pointer needs two fundamentally different ways to attach to an AI provider — because providers come in two forms: **terminal CLIs** (opencode, Claude Code, Codex) and **web UIs** (ChatGPT, Claude.ai, Gemini).

```
                    ┌────────────────────────────┐
                    │       AI Provider          │
                    └────────────┬───────────────┘
                                 │
                ┌────────────────┴────────────────┐
                │                                  │
    ┌───────────▼───────────┐        ┌─────────────▼──────────┐
    │  Terminal-based       │        │  Browser-based         │
    │                       │        │                        │
    │  Spawn as child proc  │        │  Open in default       │
    │  Pipe stdin/stdout    │        │  browser with shared   │
    │  Context as text      │        │  cookies (existing     │
    │  Panel or terminal    │        │  login session)        │
    │                       │        │  Context via URL param │
    │  opencode, Claude     │        │  or automation         │
    │  Code, Codex          │        │                        │
    │                       │        │  ChatGPT, Claude.ai,   │
    │                       │        │  Gemini                │
    └───────────────────────┘        └────────────────────────┘
```

### Path A: Terminal-based (stdin/stdout)

**How it works:**

```
User types in panel → panel spawns provider CLI → writes context + query to stdin
→ provider reads stdin → provider thinks → provider writes to stdout
→ panel reads stdout → renders in conversation UI
```

**Why shared cookies matters here too:** The terminal CLI uses the user's existing credentials from their environment (API keys, OAuth tokens, config files). The same principle — Pointer shouldn't manage auth. The provider is already authenticated because the user already set it up.

**Providers:**

| Provider | Session? | Context delivery | Notes |
|---|---|---|---|
| `opencode pointer "query"` | ❌ one-shot | CLI arg | Restart each turn, re-inject history |
| `claude -p "query"` | ❌ one-shot | stdin | Same, but via pipe |
| `claude` (no flags) | ✅ interactive | stdin (detect prompt) | Keep alive, pipe each turn |
| `codex` | ✅ interactive | stdin (detect prompt) | Keep alive, pipe each turn |

**Session approach (recommended):** Keep provider alive between turns. Detect prompt character (`> `, `▶ `). Send each message to stdin.

**Fallback:** If session mode fails, re-inject conversation history each turn as context.

### Path B: Browser-based (Shared Cookies)

**How it works:**

```
User selects screen content → Pointer opens ChatGPT/Claude.ai/Gemini in browser
→ browser already has user's login cookies → user is authenticated
→ context is injected into the chat input via URL param or automation
→ user sees their familiar AI UI with context pre-filled
→ AI responds in the browser tab — no panel needed
```

**Why shared cookies:** The browser has the user's existing login session. This means:
- No API keys to configure
- Custom instructions, saved conversations, knowledge bases are available
- Billing, usage limits, teams are already set up
- The user gets their familiar AI UI — not a custom panel

**Context injection:**

| Method | How | Reliability | Dependencies |
|---|---|---|---|
| **URL prefill** | Append `?q=` or `?prompt=` to the chat URL | Low (few providers support it) | None |
| **Browser automation** | Playwright/CDP: open page, type into input, submit | High | `@playwright/test` (15MB) |
| **Clipboard + toast** | Write context to clipboard, show "Paste into AI" toast | Medium (manual step) | None |
| **Bookmarklet** | User bookmark reads URL hash and fills input | Medium (setup required) | None |

**Providers:**

| Provider | URL | Cookie domains | Prefill support |
|---|---|---|---|
| ChatGPT | `https://chatgpt.com` | `chatgpt.com`, `openai.com` | `?q=` (sometimes) |
| Claude.ai | `https://claude.ai` | `claude.ai`, `anthropic.com` | `?q=` (sometimes) |
| Gemini | `https://gemini.google.com` | `google.com` | URL encoding |

**Verdict:** Browser-based is best when:
- The provider has no CLI (ChatGPT, Gemini)
- The user wants their existing web UI with custom instructions/knowledge bases
- The user wants a second opinion alongside their terminal provider
- The user isn't a developer (no terminal comfort)

### The Two-Path Summary

| | Terminal-based | Browser-based |
|---|---|---|
| **How** | Spawn CLI, pipe stdin/stdout | Open browser, inject cookies, prefill input |
| **Auth** | Existing CLI credentials (API keys, tokens) | Existing browser cookies (login session) |
| **Context** | Text in stdin or CLI arg | URL param or Playwright automation |
| **Output** | Panel or terminal stdout | Provider's own web UI (no panel needed) |
| **Session** | Detect prompt char, continue piping | Browser tab stays open naturally |
| **Best for** | opencode, Claude Code, Codex | ChatGPT, Claude.ai, Gemini |
| **Deps** | Provider CLI must be installed | Browser with login cookies |

---

## 2. Cross-Platform Context Capture — Platform Gaps

### macOS (current — works)

| Tool | Current approach | Status |
|---|---|---|
| get_cursor_context | JXA `System Events` + `Application.selection()` | ✅ Works |
| get_mouse_position | JXA `mouseLocation()` | ✅ Works |
| get_selected_text | JXA `Application(appName).selection()` | ✅ Works on most Cocoa apps |
| capture_region | `screencapture -i` | ✅ Works |
| click/type | JXA `System Events` process.keystroke | ✅ Works but slow |

### Linux — Gaps to Investigate

| Tool | Approach | Question |
|---|---|---|
| get_mouse_position | `xdotool getmouselocation` | Works on X11. What about Wayland? `wlr-randr` doesn't give mouse position. |
| get_selected_text | `xsel -o` | Works for X11 selection. Wayland: `wl-paste -p` only works if the selection tool supports it. |
| get_active_app | `xdotool getactivewindow getwindowname` | Works on X11. Wayland: no standard way to get active window. `hyprctl` or `swaymsg -t get_tree` but distro-specific. |
| capture_region | `gnome-screenshot -a` | Works on GNOME. KDE: `spectacle -r`. Wayland: `grim -g "$(slurp -p)"`. No universal tool. |
| click/type | `xdotool click` / `ydotool` | X11: works. Wayland: `ydotool` needs root or a daemon. Not ideal. |

**The Linux Blocker:** Wayland doesn't support cross-desktop accessibility the way X11 does. There's no universal mouse/selection/active-window API.

**Approach A:** Detect X11 vs Wayland. Use `xdotool` for X11, distribute-specific tools for Wayland (with prominent warnings).

**Approach B:** Use AT-SPI (Accessibility Toolkit) via D-Bus. Works on both X11 and Wayland for GNOME/KDE. More code but more reliable. Example: `gdbus call --session --dest org.a11y.atspi.Registry --object-path /org/a11y/atspi/registry/root --method org.a11y.atspi.Registry.GetDesktop`.

**Verdict:** AT-SPI Approach B is the right long-term answer. For MVP, Approach A with a Wayland fallback message ("install xdotool or switch to X11").

### Windows — Gaps to Investigate

| Tool | Approach | Question |
|---|---|---|
| get_mouse_position | `[System.Windows.Forms.Cursor]::Position` via PowerShell | ✅ Works |
| get_selected_text | `[System.Windows.Forms.Clipboard]::GetText()` | ❌ Only works if text is actually on clipboard. No reliable "selection without clipboard" API. |
| get_active_app | Win32 `GetForegroundWindow()` + `GetWindowText()` via PowerShell | ✅ Works |
| capture_region | `SnippingTool.exe` or Rectangle via PowerShell | SnippingTool is not scriptable (no CLI args). Need a custom approach. |
| click/type | `user32` `SendMessage` / `SendKeys` | `SendKeys` is unreliable. `UI Automation` via PowerShell is more reliable but verbose. |

**Key Blocker:** SnippingTool.exe cannot be automated via CLI. It's a GUI app meant for user interaction.

**Solutions for region capture on Windows:**
1. Use PowerShell to create a transparent overlay form with mouse capture (no deps, ~30 lines)
2. Use the .NET `Graphics.CopyFromScreen` API to capture a specific rectangle
3. Bundle a tiny `capture.exe` compiled from C# (single file, self-contained)

**Verdict:** Solution 1 (PowerShell transparent overlay) is the simplest — no compiled code needed.

---

## 3. Conversation Continuity — Buffer Eviction Problem

### The Problem

```
turn 1: buffer writes conversation-1a.json (the first AI reply)
turn 2: buffer writes conversation-1b.json (follow-up)
turn 3: buffer writes conversation-1c.json (another follow-up)
...
turn 50: buffer hits max size
         → LRU evicts conversation-1a.json (oldest)
         → but conversation-1b.json through 1c.json still exist
         → partial conversation, broken state
```

### The Fix

Group conversation files under a single key hierarchy:

```
~/.pointer/buffer/conversations/conv-1712345678/
├── 0001-turn.json    ← created: T+0s, accessed: T+50s
├── 0002-turn.json    ← created: T+30s, accessed: T+80s
└── 0003-turn.json    ← created: T+60s, accessed: T+110s
```

**Eviction rule:** When a conversation is evicted, delete the entire directory — not individual turns.

### Implementation

```javascript
// Group key with "/" as separator
buffer.writeConversation(convId, turnData) {
  // Creates: ~/.pointer/buffer/conv-1712345678/turn-001.json
  const key = `conv-${convId}/turn-${turnNum}.json`;
  return this.write(key, data, { type: "conversation" });
}

// Evict entire conversation
evict() {
  while (this.totalBytes() > this.maxBytes) {
    const oldestConv = this.getOldestConversation();
    this.deleteConversation(oldestConv);
  }
}

deleteConversation(convId) {
  const prefix = `conv-${convId}/`;
  for (const key of Object.keys(this.items)) {
    if (key.startsWith(prefix)) this.delete(key);
  }
}
```

### Key Question

Should the buffer use its own eviction policy (LRU), or should it delegate to the conversation panel?

**Answer:** Buffer is dumb storage. The panel controls what stays and what goes. But eviction must be atomic per conversation to avoid partial data.

---

## 4. Panel Positioning — Cross-Platform Window Control

### macOS (works)

```javascript
// AppleScript: create Chrome window at specific bounds
Application("Google Chrome").windows[0].bounds = {x, y, w, h};
// Fallback: default browser + System Events reposition
Application("System Events").processes["Safari"].windows[0].position = {x, y};
```

### Linux — Two Approaches

**Approach A: wmctrl (X11)**
```bash
wmctrl -i -r $WID -e 0,x,y,w,h
```
→ Works on X11. Window ID must be known.

**Approach B: Set browser preference (no window control)**
```bash
# Just open the HTML file, let the user position it
xdg-open ~/.pointer/buffer/drawer.html
```
→ Works everywhere. No positioning control.

**Approach C: ydotool (Wayland)**
```bash
ydotool mousemove --absolute x y  # move to position
```
→ Not ideal (moves the actual mouse cursor).

### Windows

```powershell
# PowerShell: move a window by its title
Add-Type -AssemblyName UIAutomationClient
$cond = New-Object System.Windows.Automation.PropertyCondition(
  [System.Windows.Automation.AutomationElement]::NameProperty, "Pointer Drawer")
$el = [System.Windows.Automation.AutomationElement]::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children, $cond)
$pattern = $el.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
$pattern.SetWindowVisualState("Normal")
$el.Current.BoundingRectangle  # read position
```

→ Works but verbose. Need to use UI Automation API via PowerShell.

### Verdict

| Platform | Approach | Reliability |
|---|---|---|
| macOS | AppleScript Chrome bounds | High (Chrome required) |
| Linux X11 | wmctrl | Medium (wmctrl must be installed) |
| Linux Wayland | No API — skip positioning | N/A — open in browser at default position |
| Windows | PowerShell UI Automation | Medium (PowerShell 5.1+ required) |

**Recommendation:** Ship positioning as best-effort. If it fails, just open the HTML in the default browser at default position. The panel is still usable — just not positioned perfectly.

---

## 5. Provider Start/Stop Lifecycle

### Question

When does the provider process start and stop?

### Options

**A. Start on first user input, stop when panel closes**
```
panel opens → user types → spawn provider → provider exits after response → keep panel open
                                                                    ↓
                                                          user types again → re-spawn provider
```

→ Simple. Each response is a fresh provider process.
→ Downside: No conversation context preserved by the provider. Panel must re-inject history.

**B. Start on panel open, keep alive for entire session**
```
panel opens → spawn provider (interactive mode) → provider waits for input
user types → send to stdin → provider responds → provider waits for next input
user types → send to stdin → provider responds → ...
panel closes → kill provider process
```

→ Complex. Need to detect when provider is "ready" vs "thinking."
→ Upside: Provider maintains its own conversation context naturally.

**Detecting "ready" state:**
```javascript
// Provider is "ready" when it writes a prompt to stdout
// opencode prompt: "▶ "
// Claude Code prompt: "> "
// We detect the prompt string and enable input

let buffer = '';
provider.stdout.on('data', (chunk) => {
  buffer += chunk;
  if (buffer.endsWith('▶ ') || buffer.endsWith('> ')) {
    // Provider is ready for next input
    panel.enableInput();
  }
  panel.appendOutput(chunk);
});
```

### Verdict — For Terminal-based providers

Approach B (persistent session) is the correct architecture. Spawn once, detect prompt character, pipe each turn to stdin. For **browser-based** providers, there is no spawn/kill cycle — the browser tab stays open naturally and the user manages it.

---

## 6. Security Model — Cross-Platform Considerations

### Current macOS Trust Model

```
User grants Accessibility permissions to Terminal/iTerm2
  → Pointer inherits those permissions via osascript
  → No additional trust prompt needed
```

### Linux

```
xdotool / xsel need no special permissions (X11 allows this by default)
AT-SPI: some distros require a11y enabled in settings
Wayland: almost nothing works without explicit protocol support
```

### Windows

```
PowerShell: no special permissions (runs as the current user)
UI Automation: needs to run as same integrity level as target app
  → Can't automate elevated (Admin) windows from a non-admin process
```

### Verdict

Windows has a real limitation: Pointer can't read or interact with apps running as Administrator. Document this as a known limitation.

---

## Summary of Decisions Needed

| # | Question | Proposed Answer |
|---|---|---|
| 1 | How to maintain conversation context across turns? | **Terminal:** Keep provider alive in interactive mode, detect prompt char, pipe stdin. **Browser:** Tab stays open naturally — context is in the chat input. |
| 2 | How to choose terminal vs browser path? | If CLI exists and user is a developer → terminal. If no CLI or user wants web UI + custom instructions/knowledge bases → browser. |
| 3 | How to inject context into browser-based providers? | Priority: URL prefill (zero deps) → Playwright automation (most reliable) → clipboard toast (manual fallback). |
| 4 | How to share cookies with browser provider? | Use the user's default browser profile. No cookie injection needed — just open the URL in their existing session. |
| 5 | How to handle Linux Wayland? | Best-effort. X11 tools (xdotool, xsel) with Wayland warning message. |
| 6 | How to capture region on Windows? | PowerShell transparent overlay form (no compiled code). |
| 7 | How to evict conversation files from buffer? | Atomic per-conversation: delete all turns for a conversation together. |
| 8 | How to position panel on Linux/Windows? | Best-effort. wmctrl (Linux X11), PowerShell Automation (Windows). Fall back to default position. |
| 9 | Windows UAC limitation? | Document: can't interact with elevated/admin windows. |
