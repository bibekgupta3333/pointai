# Three Blind Spots — Designs

## 1. AI Pointing Back at Screen

### The Problem

The AI can see your screen but can't interact with it. It describes things with words when a simple arrow or highlight would be clearer.

```
User: "What's wrong with this chart?"
AI: "The Y-axis starts at 1000, not 0, which exaggerates the spike."
     ← User has to FIND the Y-axis in the chart
     ← User has to mentally map "starts at 1000" to the visual
```

### The Solution — Annotated Screenshot

The simplest path: the AI annotates the screenshot it already has, and Pointer displays the annotated version.

```
Flow:

1. User captures a screen region (screenshot)
2. Screenshot + text context sent to AI
3. AI returns: { text: "...", annotated_image: "data:image/png;base64,..." }
4. Drawer shows: text response + side-by-side annotated screenshot
                                 or
                    togglable "Show original" ↔ "Show annotated"
```

### When Annotations Apply

Annotations only work when Pointer has a **screenshot** of what the user was looking at — i.e. region captures (`--region`, `Opt+Shift+R`). For text-only captures (`--text`, `Opt+Shift+D`), there's no image to annotate, so the AI returns text-only responses.

The drawer automatically detects whether a screenshot was captured and adds the annotation instructions to the system prompt only when one exists.

### Protocol

The AI embeds structured annotation data inside its text response. Pointer parses it from the output:

```
The Y-axis starts at 1000, not 0, which exaggerates the spike.

{"annotations": {"overlays": [
  {"type": "arrow", "from": [400, 300], "to": [400, 200], "color": "#ff4444"},
  {"type": "highlight", "x": 350, "y": 180, "w": 100, "h": 20, "color": "rgba(255,255,0,0.3)"},
  {"type": "circle", "cx": 400, "cy": 200, "r": 15, "color": "#ff4444"},
  {"type": "label", "x": 410, "y": 190, "text": "Starts at 1000", "color": "#ff4444"}
]}}
```

**Parsing:** The drawer scans the provider's output for `{"annotations": ...}` JSON blocks. If found, it strips the JSON from the text display and renders the overlays on the original screenshot. If the JSON is malformed or missing, it just shows the text — no crash, no error.

**Overlay types:**

| Type | Fields | Renders as |
|---|---|---|
| `arrow` | `from: [x,y], to: [x,y], color` | Line with arrowhead |
| `highlight` | `x, y, w, h, color` | Translucent rectangle |
| `circle` | `cx, cy, r, color` | Hollow circle outline |
| `label` | `x, y, text, color` | Monospace text |

**Coordinate system:** All coordinates are relative to the captured region (not the full screen). Origin is top-left of the captured area.

### Implementation — `agent/pointer-annotate.js`

```javascript
// agent/pointer-annotate.js
// Takes a screenshot + annotation instructions, returns annotated image

function renderAnnotations(imagePath, annotations) {
  const canvas = createCanvas(imageWidth, imageHeight);
  const ctx = canvas.getContext('2d');
  const img = loadImage(imagePath);
  ctx.drawImage(img, 0, 0);

  for (const a of annotations.overlays) {
    switch (a.type) {
      case 'arrow':
        // Draw arrow from a.from to a.to
        ctx.beginPath();
        ctx.moveTo(a.from[0], a.from[1]);
        ctx.lineTo(a.to[0], a.to[1]);
        ctx.strokeStyle = a.color;
        ctx.lineWidth = 3;
        ctx.stroke();
        break;
      case 'highlight':
        ctx.fillStyle = a.color;
        ctx.fillRect(a.x, a.y, a.w, a.h);
        break;
      case 'circle':
        ctx.beginPath();
        ctx.arc(a.cx, a.cy, a.r, 0, 2 * Math.PI);
        ctx.strokeStyle = a.color;
        ctx.lineWidth = 3;
        ctx.stroke();
        break;
      case 'label':
        ctx.fillStyle = a.color;
        ctx.font = '14px monospace';
        ctx.fillText(a.text, a.x, a.y);
        break;
    }
  }

  return canvas.toDataURL(); // base64 PNG
}
```

**Zero dependencies.** A canvas API exists in Node.js (`canvas` package) or we render in-browser HTML with a `<canvas>` element.

### The Annotations Provider Protocol

The AI provider needs to know it CAN return annotations. Pointer adds to the system prompt:

```
You can point at things on the user's screen by returning structured data.
If you return a JSON block with "annotations" in your response, Pointer
will draw arrows and highlights on the screenshot.

Format:
{"annotations": {"overlays": [
  {"type": "arrow", "from": [x,y], "to": [x,y], "color": "#ff4444"},
  {"type": "highlight", "x": 100, "y": 200, "w": 50, "h": 30, "color": "rgba(255,255,0,0.3)"},
  {"type": "circle", "cx": 100, "cy": 200, "r": 15, "color": "#ff4444"},
  {"type": "label", "x": 100, "y": 200, "text": "Look here", "color": "#ff4444"}
]}}

Coordinate origin is top-left of the captured region (not the full screen).
Use this when it would be clearer to SHOW the user than to TELL them.
```

### Display

The drawer shows the conversation with the annotated screenshot inline:

```
┌──────────────────────────────────────────────┐
│  Pointer Conversation                         │
├──────────────────────────────────────────────┤
│                                              │
│  You: What's wrong with this chart?          │
│                                              │
│  ┌──────────────────────────────────────┐    │
│  │  Screenshot with annotations         │    │
│  │  [arrow pointing at Y-axis]          │    │
│  │  [highlight on values 1000-2000]     │    │
│  └──────────────────────────────────────┘    │
│                                              │
│  AI: The Y-axis starts at 1000, not 0,       │
│  which exaggerates the spike. See the        │
│  highlighted area above.                      │
│                                              │
└──────────────────────────────────────────────┘
```

### Beyond Screenshots — Live Overlay (v2)

For advanced use cases, instead of annotating the screenshot, Pointer draws directly on the user's screen with a transparent overlay window.

**macOS:** A frameless `NSWindow` with `ignoresMouseEvents` set, created via a small Swift/AppleScript helper or via Platform: OS.

```javascript
// Create a transparent overlay at screen coordinates
// macOS: via Platform: OS or a small helper binary
// Cross-platform: Electron frameless window with transparent:true

function createOverlay() {
  // Opens a frameless, transparent, click-through window
  // Covers the full screen or a specific region
  // Canvas draws arrows and highlights on top of the user's actual apps
}
```

**Problem — Coordinate drift.** The user might scroll or resize between capture and display. Fix: re-capture the active app's window position/scroll state before rendering. If it changed, invalidate the annotations and fall back to the annotated screenshot.

### When to Use Which

| Scenario | Screenshot annotations | Live overlay |
|---|---|---|
| Static content (chart, image, dialog) | ✅ Best approach | ✅ Works but overkill |
| Scrolling content (code, terminal) | ✅ Annotated screenshot is stable | ❌ Coordinates drift |
| Interactive UI (user needs to click) | ❌ Can't show what to click | ✅ Draw arrow to button |
| Multi-step instructions | ✅ Annotate each step on the screenshot | ❌ Overlay gets cluttered |

**Verdict:** Start with screenshot annotations (v1). Live overlay (v2) only if users ask for it.

---

## 2. Privacy as Moat

### The Problem

Every context capture sends data to an AI provider. The user has no visibility into what was captured, when, or where it went. For a tool that "sees everything on your screen," this is the #1 trust issue.

### Three Features

#### Feature A: Capture Log

Every context capture is logged locally as a human-readable audit trail.

```
~/.pointer/log/
├── 2026-05-21.jsonl          ← daily log file
└── index.json                ← quick lookup by timestamp
```

Each entry:
```json
{
  "timestamp": "2026-05-21T14:30:00.000Z",
  "mode": "drawer-text",
  "provider": "opencode",
  "app": "Google Chrome",
  "windowTitle": "AWS Console — CloudWatch",
  "characterCount": 142,
  "hasScreenshot": false,
  "duration": 3200,
  "wasBlocked": false
}
```

**No content is logged** — just metadata. Content is in the buffer (temporary, auto-evicted). The log persists indefinitely (metadata only, negligible size). The log answers "what did Pointer see and when?" without storing what it actually saw.

**Key privacy distinction:**

```
┌──────────────────────────────────────────────────┐
│                   Pointer                          │
│                                                    │
│  1. Context captured on your machine               │
│  2. Privacy zones filter it BEFORE it leaves       │
│  3. Capture log records metadata (no content)      │
│  4. Filtered context sent to AI provider           │
│                                                    │
│  ⚠ Pointer cannot control what the AI provider     │
│    does with the data once it arrives there.        │
│    Use air-gap mode for true zero-trust.           │
└──────────────────────────────────────────────────┘
```

**User visible:** `node agent/pointer-log.js --today` or a "Privacy" button in the drawer.

#### Feature B: Privacy Zones

Define what Pointer should NOT capture.

```json
// ~/.pointer/privacy.json
{
  "version": 1,
  "zones": [
    {
      "name": "Password managers",
      "type": "app",
      "app": "1Password"
    },
    {
      "name": "Private Slack DMs",
      "type": "window",
      "app": "Slack",
      "windowPattern": ".*(DM|direct message).*"
    },
    {
      "name": "Incognito browsers",
      "type": "window",
      "app": "Google Chrome",
      "windowPattern": "Incognito"
    },
    {
      "name": "Sensitive regex",
      "type": "content",
      "pattern": "(password|secret|token|API_KEY|sk-[a-zA-Z0-9]+)"
    }
  ]
}
```

**How it works:**

```javascript
// In Desktop Service, before returning context:
function filterContext(context, privacy) {
  for (const zone of privacy.zones) {
    switch (zone.type) {
      case 'app':
        if (context.activeApp === zone.app) {
          return { blocked: true, reason: `App blocked: ${zone.name}` };
        }
        break;
      case 'window':
        if (context.activeApp === zone.app &&
            context.windowTitle?.match(new RegExp(zone.windowPattern, 'i'))) {
          return { blocked: true, reason: `Window blocked: ${zone.name}` };
        }
        break;
      case 'content':
        if (zone.pattern && context.selectedText?.match(new RegExp(zone.pattern, 'i'))) {
          context.selectedText = '[REDACTED — matched privacy rule]';
        }
        break;
    }
  }
  return context;
}
```

**Managing privacy zones:** Users can add, remove, or list zones via CLI:

```bash
node agent/pointer-privacy.js --list                    # show all zones
node agent/pointer-privacy.js --add-app "1Password"     # block an app
node agent/pointer-privacy.js --add-regex "API_KEY.*"   # redact patterns
node agent/pointer-privacy.js --remove 2                # remove zone by index
node agent/pointer-privacy.js --status                  # show if any zones are active
```

Or via the drawer's "Privacy" panel (shield icon), which shows a toggle per zone.

**Redaction visual:** When content is blocked/redacted, the drawer shows a clear indicator:

```
┌────────────────────────────────────────────┐
│  ⚠ Privacy zone active: "Password managers" │
│  Context was not sent to the AI provider.   │
│                                              │
│  [Override for this capture] [Edit zones]   │
└────────────────────────────────────────────┘
```

#### Feature C: Air-gap Mode

Pointer refuses to send context to any remote provider. All AI runs locally.

```json
// ~/.pointer/config.json
{
  "privacy": {
    "airgap": true,
    "localProvider": {
      "type": "ollama",
      "model": "llama3.2",
      "endpoint": "http://localhost:11434"
    }
  }
}
```

Or for true offline:
```json
{
  "privacy": {
    "airgap": true,
    "localProvider": {
      "type": "executable",
      "command": ["llama-cli", "-m", "/models/llama-7b.gguf"]
    }
  }
}
```

**When air-gap is on:**
- All terminal-based provider configs are ignored
- Browser-based provider URLs are not opened
- Pointer uses the local model exclusively
- The drawer shows a green "🔒 Air-gap active" badge
- No data ever reaches the network

**Tradeoffs:** Local models are slower and less capable. The user knowingly accepts this for privacy.

### Implementation Plan

| Feature | Effort | Location | Interaction |
|---|---|---|---|---|
| Capture log | ~2h | `agent/pointer-log.js` | Logs metadata after each capture |
| Privacy zones | ~4h | `mcp/desktop/privacy.js`, `agent/pointer-privacy.js` | Filters context + CLI to manage zones |
| Air-gap mode | ~1h | `~/.pointer/config.json` | Switches provider from remote to local |
| Log viewer | ~2h | Drawer "Privacy" tab, `agent/pointer-log.js --today` | Shows today's captures in drawer + CLI |

### User Experience

The drawer gets a small "shield" icon in the corner:

```
┌──────────────────────────────────────────┐
│  Pointer Conversation           🛡 │  ⚙️ │
├──────────────────────────────────────────┤
```

Clicking the shield shows:

```
Privacy
─────────────────────────────────────
📍 Last capture: 14:30  (AWS Console, 142 chars)
📍 Captures today: 23
📍 Blocked: 2 (1Password, Slack DM)
🔒 Air-gap: Off  [Enable]

[View full log] [Edit privacy zones]
```

---

## 3. Architecture Fork — Tool vs Layer

### The Fork

| | Tool (current) | Layer |
|---|---|---|
| **Runs** | On demand (hotkey) | Always (background daemon) |
| **Context** | Captured when invoked | Continuously monitored |
| **Proactive** | No — user must ask | Yes — suggests, alerts, anticipates |
| **Privacy** | Simple (capture on demand) | Complex (always watching) |
| **Resources** | Zero when idle | CPU/memory always |
| **Daemon** | No | Yes |

### The Decision

**Default: Tool. Opt-in: Layer.**

This is not a compromise — it's the right design for both:

1. Most users just want "select text → AI explains it." The tool path handles this perfectly. No daemon, no complexity, no privacy concerns.

2. Some users want proactive features: "notify me when my deploy finishes," "capture clipboard history," "remember what I was looking at last week." These users opt into the layer.

### How This Works

```json
// ~/.pointer/config.json
{
  "mode": "tool",        // "tool" | "layer" | "hybrid"
  "layer": {
    "enabled": false,     // opt-in
    "features": {
      "captureLog": true,
      "clipboardWatch": false,
      "notificationWatch": false,
      "proactiveSuggestions": false,
      "workflowLearning": false
    }
  }
}
```

**Mode = tool:** Everything works exactly as it does now. Hotkey invokes capture. No background process. Zero privacy questions.

**Mode = layer:** A lightweight daemon starts at login (LaunchAgent on macOS, systemd on Linux, scheduled task on Windows). It watches the active app and clipboard. When the user presses the hotkey, context includes recent history.

**Mode = hybrid:** No daemon. No background timer. On hotkey press, Pointer queries the OS for window switch history. macOS keeps a recent event log via Accessibility API that can reveal "last 3 apps the user was in." No polling, no background process — just a richer query at capture time.

### Hybrid Mode Detail

```javascript
// No daemon. No background process.
// On hotkey press, quickly check what's been happening:

function getRecentContext() {
  const now = Date.now();
  const recent = [];

  // Check last 3 window switches (via Accessibility API history)
  // macOS: System Events has a window history
  // Alternative: poll once every 30s via a cron-style timer
  // or: poll on demand — check the last N seconds of system state

  // Simplest v1: just capture current state + clipboard
  // The "recent context" is: what's on screen now + clipboard contents
  // That's already more than enough for most cases
  return {
    current: getCursorContext(),
    clipboard: getClipboardContent() // only if clipboard feature enabled
  };
}
```

Hybrid mode is a good middle ground: no daemon, but slightly richer context via on-demand polling.

### Feature Allocation

| Feature | Tool | Hybrid | Layer |
|---|---|---|---|
| Drawer (text/region) | ✅ | ✅ | ✅ |
| Quick (notification) | ✅ | ✅ | ✅ |
| Clipboard mode | ✅ | ✅ | ✅ |
| Inline mode | ✅ | ✅ | ✅ |
| Capture log | ✅ writes on capture | ✅ writes on capture | ✅ continuous |
| Privacy zones | ✅ | ✅ | ✅ |
| Temporal context (last N sec) | ❌ | ✅ (query OS history at hotkey time) | ✅ (always watching) |
| Clipboard history | ❌ | ❌ | ✅ |
| Notification capture | ❌ | ❌ | ✅ |
| Proactive suggestions | ❌ | ❌ | ✅ |
| Workflow learning | ❌ | ❌ | ✅ |
| Pointer SDK (app context) | ✅ (on demand) | ✅ | ✅ |
| Air-gap mode | ✅ | ✅ | ✅ |

### The Default Behavior

When a user installs Pointer:

```
1. First run — no config, no daemon
2. All hotkeys work (tool mode)
3. Privacy zones are empty (nothing blocked by default)
4. Capture log is running silently in the background
   → Just writes to ~/.pointer/log/ after each capture
   → No daemon — the log write happens in the hotkey process
5. User can configure privacy zones, air-gap, and layer mode at any time
```

The user NEVER gets a daemon without explicitly opting in. The capture log doesn't require a daemon — it writes on each hotkey invocation.

### Architecture Decision Record

```
Date: 2026-05-21
Status: Accepted

Context:
  Pointer currently runs as a tool (hotkey → capture → done).
  Several features (temporal context, proactive suggestions,
  workflow learning) require background monitoring.

Decision:
  Tool mode is the default. Layer mode is opt-in.
  Hybrid mode (no daemon, on-demand polling) is a middle ground.

Consequences:
  - Most users get the simple, familiar hotkey experience
  - Advanced features require explicit opt-in with privacy disclosures
  - No user gets a surprise daemon
  - The codebase maintains both paths cleanly
```

---

## Summary

| Blind spot | Solution | Effort | When |
|---|---|---|---|
| AI can't point at screen | Annotated screenshot (v1) — AI returns overlay coordinates, Pointer renders on canvas | ~4h | Phase 4 (panel polish) |
| Privacy | Capture log + privacy zones + air-gap mode | ~8h | Now (highest ROI) |
| Tool vs Layer | Default: tool. Opt-in: layer. Hybrid as middle ground. | Design decision (done) | Now |
