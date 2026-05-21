# Pointer Modes

> Modes are the different ways a user interacts with Pointer. Each mode describes the full interaction flow: how context is captured, where output appears, and whether follow-up is possible.
>
> See [`provider-scaffold.md`](../user/provider-scaffold.md) for how each mode attaches to an AI provider, and [`how-to-invoke.md`](../user/how-to-invoke.md) for setup instructions.

---

## Mode Design Space

Every mode is defined by 5 axes:

| Axis | Options |
|---|---|
| **Capture** | selected text, screen region, clipboard, cursor context, active app |
| **Output** | drawer, terminal, notification, clipboard, inline (type into active app) |
| **Lifecycle** | one-shot (done after response) or session (stays open for follow-ups) |
| **Trigger** | hotkey, right-click menu, CLI command |
| **Richness** | plain text (fast), markdown (formatted), image (region capture) |

---

## Proposed Modes

### 1. Drawer — Session (Terminal Provider)

```
Trigger:  Hotkey (Opt+Shift+D/R) or right-click
Capture:  Selected text (D) or screen region (R)
Output:   Floating HTML panel at cursor
Lifecycle: Session — panel stays open, user types follow-ups
Richness:  Full markdown + images
Provider:  Terminal-based (opencode, Claude Code, Codex spawned as child process)
```

**What it solves:** You're reading docs, debugging an error, or exploring a UI. You want a persistent AI companion visible at the edge of your screen. Select text → Panel appears → AI explains via stdin/stdout pipe → Type follow-ups → Panel stays until dismissed.

**Already built** for terminal providers. The panel is the output surface when you want a dedicated AI chat view.

---

### 2. Drawer — Browser Provider (AI Web UI)

```
Trigger:  Hotkey (Opt+Shift+B)
Capture:  Selected text or screen region
Output:   Provider's own web UI (ChatGPT, Claude.ai, Gemini) in browser tab
Lifecycle: Session — browser tab stays open naturally
Richness:  Whatever the web UI supports (markdown, images, files, voice)
Provider:  Browser-based (shared cookies, context via URL/automation)
```

**What it solves:** You want the AI provider's full web experience — custom instructions, knowledge bases, saved conversations, projects, GPTs — with your screen context pre-filled. No panel, no custom UI. The provider's own chat interface with Pointer's context already in the input box.

**Flow:**
```
1. Select text on screen
2. Press Opt+Shift+B
3. Browser opens ChatGPT/Claude.ai/Gemini (already logged in via cookies)
4. Context appears in the chat input box (via URL param or automation)
5. User types their question or presses Enter
6. AI responds in the familiar web UI
7. Conversation is saved in the provider's own history
```

**Why no panel:** The provider's web UI is the panel. Pointer just gets the context in there. The user interacts with the AI in their familiar interface.

**Not yet built.** Requires browser provider support.

---

### 2. Drawer Codex

```
Trigger:  Hotkey (Opt+Shift+X)
Capture:  Screen region (screenshot)
Output:   Floating HTML panel (same as Drawer, but uses Codex CLI as provider)
Lifecycle: Session
Richness:  Image + text
```

**What it solves:** You need a second opinion. The default provider is opencode. This mode opens the same drawer but routes through Codex CLI instead. Compare answers side by side.

**Trigger rationale:** `X` for Codex (the letter X references the "X" in Codex).

**Not yet built.** Requires provider selection support in the drawer.

---

### 3. Quick — Notification

```
Trigger:  Hotkey (Opt+Shift+N)
Capture:  Selected text (auto-detect)
Output:   System notification
Lifecycle: One-shot — notification auto-dismisses
Richness:  Plain text only (<200 chars)
```

**What it solves:** Fastest possible interaction. Select text, hit hotkey, 2 seconds later a notification appears with the AI's answer. No panel, no context switch, no window management. For simple questions: "what's this function?", "translate this", "is this correct?"

**Implementation:**
```bash
# macOS: Foundation notification via osascript
osascript -e 'display notification "..." with title "Pointer"'
# Notification click → opens full drawer for follow-up
```

**Limitations:** Only works on macOS (osascript). <200 chars. No code blocks or formatting.

---

### 4. Clipboard

```
Trigger:  Hotkey (Opt+Shift+C)
Capture:  Selected text
Output:   System clipboard
Lifecycle: One-shot — AI result in clipboard, brief toast
Richness:  Plain text
```

**What it solves:** You want the AI's response somewhere else — email, chat, document, PR comment. Select text → AI writes response → paste anywhere. No drawer, no notification.

**Example:**
```
1. Select: "Explain dependency injection in one sentence"
2. Hit Opt+Shift+C
3. Wait 2s (brief spinner)
4. Brief toast: "Copied!" → auto-dismisses
5. Cmd+V anywhere: "A technique where an object receives its dependencies
   from an external source rather than creating them itself."
```

**Partially built** via `pointer-select.js --clipboard`. Needs AI invocation added.

---

### 5. Inline

```
Trigger:  Hotkey (Opt+Shift+I)
Capture:  Selected text
Output:   Typed into active app at cursor position
Lifecycle: One-shot — AI result replaces or appends to selection
Richness:  Plain text (keystroke-safe)
```

**What it solves:** You're in your editor, you select an error message, you want the AI's explanation to appear right there as a comment — no copying, no pasting, no drawer.

**Example:**
```
1. Select: "TypeError: Cannot read property 'foo' of undefined"
2. Hit Opt+Shift+I
3. AI writes adjacent to cursor:
   // This happens when bar is null. Add a guard: if (bar?.foo)
```

**Risk:** Destructive — AI output is typed as keystrokes into the active app. Must have safety gates.

**Not yet built.**

---

### 6. Terminal

```
Trigger:  Hotkey (Ctrl+Opt+Shift+A) or CLI
Capture:  Selected text or cursor context
Output:   Terminal stdout
Lifecycle: One-shot — output scrolls past
Richness:  Plain text (terminal-safe)
```

**What it solves:** You're already in the terminal. You don't want a drawer popping up on your screen. Select text → AI response printed right in your terminal.

**Already built** as `pointer.js` and `pointer-select.js` variants.

---

### 7. Buffer — Replay

```
Trigger:  Hotkey (Opt+Shift+L) or CLI
Capture:  None (read from buffer)
Output:   Drawer (replays last result) or terminal (search/export)
Lifecycle: One-shot — displays historical data
Richness:  Whatever the original output was
```

**What it solves:** You closed the drawer but want to see the last response again. Or you want to search through past captures.

**Commands:**
```
node agent/pointer-buffer.js --replay          # re-open last result in drawer
node agent/pointer-buffer.js --replay 3        # re-open conversation #3
node agent/pointer-buffer.js --search "error"  # find captures containing "error"
node agent/pointer-buffer.js --export 3        # export conversation #3 as markdown
```

**Already built** (`--replay` re-opens drawer). Needs search and export.

---

## Mode × Capability Matrix

| Mode | Drawer (terminal) | Drawer (browser) | Quick | Clipboard | Inline | Terminal | Buffer |
|---|---|---|---|---|---|---|---|
| Session (follow-ups) | ✅ | ✅ (browser tab) | ❌ | ❌ | ❌ | ❌ | ❌ |
| Image capture | ✅ | ✅ (web UI) | ❌ | ❌ | ❌ | ❌ | ✅ (display) |
| Multi-provider | ✅ | ✅ (any web provider) | ✅ | ✅ | ✅ | ✅ | Provider-independent |
| Zero screen space | ❌ | ✅ (existing browser) | ✅ | ✅ | ✅ | ✅ | ❌ |
| Out of band (no focus loss) | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ✅ |
| Persisted to disk | ✅ (buffer) | ✅ (provider's history) | ❌ | ❌ | ❌ | ❌ | ✅ |
| Familiar UI | ❌ (custom panel) | ✅ (provider's own UI) | N/A | N/A | N/A | N/A | N/A |
| Custom instructions/knowledge | ❌ | ✅ (web UI has them) | ❌ | ❌ | ❌ | ❌ | ❌ |
| No CLI needed | ❌ (needs CLI) | ✅ (just a browser) | ❌ | ❌ | ❌ | ❌ | ✅ |

---

## Mode Selection

### By Task

| You want to... | Use mode |
|---|---|
| ...have a conversation about what's on screen (terminal CLI) | **Drawer (terminal)** |
| ...use the AI provider's full web UI with custom instructions | **Drawer (browser)** |
| ...quickly understand something without context switch | **Quick** (notification) |
| ...get AI output into another app | **Clipboard** |
| ...get AI output in your editor without leaving it | **Inline** |
| ...get AI output in your terminal | **Terminal** |
| ...re-open or search past results | **Buffer** |
| ...get a second opinion from a different AI | **Drawer Codex** or **Drawer (browser)** |

### Hotkey Assignment

| Hotkey | Mode | Status |
|---|---|---|---|
| Opt+Shift+D | Drawer terminal (selected text) | ✅ Built |
| Opt+Shift+R | Drawer terminal (screen region) | ✅ Built |
| Opt+Shift+X | Drawer Codex (region → Codex) | ❌ Plan |
| Opt+Shift+B | Drawer browser (context → ChatGPT/Claude.ai/Gemini) | ❌ Plan |
| Opt+Shift+L | Replay last drawer | ✅ Built |
| Opt+Shift+N | Quick (notification) | ❌ Plan |
| Opt+Shift+C | Clipboard | ❌ Plan |
| Opt+Shift+I | Inline (type into app) | ❌ Plan |
| Ctrl+Opt+Shift+A | Terminal (ask) | ✅ Built |

---

## Build Priority

| Tier | Mode | Effort | Impact | Dependencies |
|---|---|---|---|---|
| 1 | **Drawer terminal session** | Already works | High | None |
| 2 | **Drawer browser** | ~2d | High | URL prefill research, Playwright automation |
| 3 | **Clipboard** | ~2h | Medium | None |
| 4 | **Quick notification** | ~4h (macOS only) | Medium | osascript |
| 5 | **Buffer search/export** | ~4h | Low-Med | Buffer needs conversation groups (architecture-investigation.md: §7) |
| 6 | **Inline** | ~8h | High | Safety gates, keystroke injection |
| 7 | **Drawer Codex** | ~4h | Low | Provider routing in drawer |

---

## Open Questions

1. **Quick notification:** macOS Foundation notifications are silent (no sound). Should we add sound? (Impractical for high-frequency use. No.)

2. **Clipboard:** Should the toast notification have an "Open in Drawer" action for follow-up? (Yes — makes clipboard a gateway to session mode.)

3. **Inline:** What's the kill switch? If the AI starts hallucinating, the user needs a way to abort mid-type. (Esc to abort. If the AI types more than N chars, stop and show a warning.)

4. **Buffer:** Should buffer entries have expiration (auto-delete after 7 days)? (No — the LRU eviction already handles space. Time-based eviction would surprise users who want to find something from last week.)

5. **Drawer vs Quick:** If both are available on the same hotkey modifier, how does the user choose? (Separate hotkeys per mode. No ambiguity.)

6. **Multi-provider:** Is Codex-only sufficient for "second opinion," or should the drawer support an arbitrary provider CLI? (Arbitrary CLI — the panel spawns whatever binary is configured. Codex is just the default alternate.)

7. **Browser drawer vs terminal drawer:** When both are available, which hotkey does the user press? (Separate hotkeys: Opt+Shift+D for terminal drawer, Opt+Shift+B for browser drawer.)

8. **Browser provider URL prefill:** Does ChatGPT/Claude.ai/Gemini actually support `?q=` or `?prompt=` query params? (Needs testing. If not, clipboard toast or Playwright is the fallback.)

9. **Browser provider context injection latency:** URL prefill is instant. Playwright automation adds 2-5s. Clipboard toast is instant but requires a user action. Which is the right default? (URL prefill first, fall back to clipboard toast. Playwright is an optional enhancement.)
