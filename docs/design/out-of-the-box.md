# Out of the Box — Blind Spots & Opportunities

> Things the current architecture doesn't address. Some are risks, some are superpowers. All worth thinking about before we build deeper.

---

## 1. The Context Only Flows One Way

**Current:** Screen → Pointer → AI → Panel. Context is a one-time snapshot: what's on screen at the moment you press the hotkey.

**What we're missing:**

**Spatial context** — The AI sees selected text but doesn't know what's around it. An error message without the surrounding code. A chart without the dashboard it lives in.

**Temporal context** — The AI sees this moment but not the 30 seconds before it. You don't get: "this error happened because you just ran `npm install` with a broken lockfile."

**Interaction context** — The AI doesn't know what you did before selecting the text. Did you just switch apps? Copy something? Open a file?

**Opportunity — Context streams, not snapshots:**

Instead of capturing context once, capture a short window around the invocation:

```
User presses Opt+Shift+D
  → Pointer grabs: current selection (now)
  → Pointer grabs: last terminal output (last 5 seconds)
  → Pointer grabs: which files changed in the last 60 seconds
  → Pointer grabs: clipboard history (last 3 items)
  → AI gets a temporal slice, not a freeze-frame
```

**Risks:** Privacy. The user didn't explicitly share "what happened 30 seconds ago." Needs a clear opt-in and visual indicator that temporal context is being captured.

---

## 2. The AI Can't Point Back at Your Screen

**Current:** You select something → AI talks about it in the panel. The AI describes what it sees with words.

**What if the AI could draw on your screen?**

```
You: "What's wrong with this chart?"
AI: "The Y-axis is mislabeled — let me show you."
     → AI sends coordinates to Pointer
     → Pointer draws an arrow overlay on your screen pointing at the Y-axis
```

**Implementation sketch:**
```javascript
// The AI could return structured output, not just text
{
  "text": "The Y-axis starts at 1000, not 0, which exaggerates the spike.",
  "overlays": [
    { "type": "arrow", "from": { "x": 400, "y": 300 }, "to": { "x": 400, "y": 200 }, "color": "red" },
    { "type": "highlight", "x": 350, "y": 180, "width": 100, "height": 20, "color": "yellow" }
  ]
}
```

**How:** A transparent overlay window (like the region selection UI, but for drawing). macOS: `NSWindow` with `ignoresMouseEvents`. Cross-platform: Electron or Tauri with a transparent frameless window.

**This is what makes Pointer different from every other AI tool.** Not just "AI that can see your screen" but "AI that can point at your screen."

**Risks:** High complexity. The AI needs to understand screen coordinates relative to your layout. If you resize or scroll between the capture and the overlay, the coordinates drift.

---

## 3. Privacy Is an Afterthought, Not a Feature

**Current:** Context capture is all-or-nothing. The Desktop Service reads whatever is on screen.

**What's missing:**

**Privacy zones** — Define areas of the screen that Pointer never captures:

```
~/.pointer/privacy.json:
{
  "blocked": [
    { "app": "Slack", "windowPattern": ".*DMs.*" },
    { "app": "1Password" },
    { "regex": "password|secret|token|API_KEY" }
  ]
}
```

**Capture log** — Every context capture is logged locally. The user can review: "what did Pointer see today?" This builds trust.

**Explicit confirmation** — Before sending context to the AI provider, show a preview of what will be sent. User confirms or edits.

**Air-gap mode** — All context stays local. The AI provider runs locally (via Ollama, llama.cpp, or a local model). No data ever leaves the machine.

**Opportunity:** Privacy could be Pointer's moat. Every other AI tool hoovers up your data. Pointer could be the one that doesn't — by default.

---

## 4. Pointer as a Protocol, Not a Product

**Current:** Pointer is a tool you run on your machine.

**What if Pointer is a protocol that any app can use?**

```javascript
// Any app can register a context provider with Pointer:
pointer.registerProvider({
  name: "Figma",
  getContext: () => ({
    app: "Figma",
    selectedLayer: { id: "123", type: "text", content: "Hello" },
    pageName: "Landing Page",
    artboard: "Hero Section"
  })
});
```

Now when you're in Figma and press the hotkey, the AI sees the Figma-specific context (layer ID, page structure), not just "some app at coordinates X,Y."

**Why this matters:** The Accessibility API gives you generic context (window title, cursor position). An SDK lets apps give you rich, structured context (function signatures, database queries, chart data, git blame).

**Implementation:** A local Unix socket or named pipe. Apps connect and register. Pointer discovers them on hotkey press.

---

## 5. The Context Is Ephemeral

**Current:** Buffer stores past captures, but there's no concept of context *relationships*.

**Opportunity — Context graph:**

Every capture is a node. Related captures are edges:

```
Capture #1: "Error: AccessDenied" (in AWS Console, 14:30)
Capture #2: "IAM policy" (in editor, 14:35)
  → Relationship: Capture #2 is a follow-up to Capture #1
  → AI can say: "You were looking at this IAM error 5 minutes ago. Here's the policy that caused it."
```

**Implementation:** After a capture, check if the user captured a similar context recently (same app, related text, within X minutes). Link them automatically.

**Why this is out of the box:** No AI tool does this today. ChatGPT gives you separate conversations. Claude Code gives you a linear session. Pointer could give you a graph of your context over time.

---

## 6. Multi-User Context

**Current:** One user, one machine, one AI.

**What about shared debugging sessions?**

```
Developer A: Sees error in staging → captures context → shares pointer://link
Developer B: Opens link → sees the exact error + AI analysis
            → adds their own context: "I think it's the Redis config"
            → AI incorporates both contexts → better diagnosis
```

**Implementation:** The `.pointer` file format bundles context + conversation. Share it via any link. The recipient opens it in their own Pointer instance and continues the conversation.

---

## 7. The AI Doesn't Know Your Workflow

**Current:** The AI sees what's on screen but doesn't know your habits.

**Opportunity — Workflow awareness:**

Pointer learns your patterns over time:
- "You always run `npm test` after editing a file in `src/`"
- "You always check CloudWatch after a deploy"
- "You always review the PR diff before merging"

When the AI knows your workflow, it can:
- Anticipate what you need next ("You just edited the API handler — want me to check if the tests still pass?")
- Offer workflow-specific advice ("You're deploying. I've checked the diff and the migration looks safe.")
- Detect anomalies ("You usually run tests before committing. Did you forget?")

**Implementation:** The buffer already stores context history. Add a pattern extractor that identifies sequences of context captures and maps them to workflows.

---

## 8. Pointer as a System Service

**Current:** Pointer is invoked explicitly (hotkey, CLI, right-click).

**What if Pointer runs as a background service and proactively offers context?**

```
User: Types "kubectl get pods" in terminal → Pointer detects a kubectl command
  → Pointer pre-fetches: "Kubernetes context: cluster=staging, namespace=default"
  → When user selects the output and presses hotkey, the AI already has the K8s context
```

**Proactive context hints:**
- You open a GitHub PR page → Pointer notes: "PR #1423, repo: pointer"
- You click into a Slack thread → Pointer notes: "Thread: #eng-deploy, topic: v2.1 release"
- You open a file in VS Code → Pointer notes: "File: src/server.js, branch: feature/auth"

Now when you press the hotkey, the AI has richer context than just "some text in some app."

**Implementation:** A lightweight daemon that watches the active app via Accessibility API (polling, not event-driven — no daemon needed, just a periodic check). Stores the current "context hint" in a temp file. The hotkey reads it.

**Risks:** This IS a daemon — contradicts the "no daemon" design principle. Option: poll on-demand (when hotkey is pressed, check what's changed in the last N seconds) instead of running continuously.

---

## 9. The Extension Model Is Too Passive

**Current:** Extensions add MCP tools (terminal, git, browser, cloud). The AI calls them when needed.

**What's missing — Extensions that push context:**

```
extension/desktop-notifications/index.js:
  Listens for macOS notifications
  When a notification arrives (deploy failed, build complete, test failure)
  → Automatically captures the notification context
  → Stores it in the buffer with a "notification" tag
  → User can later ask: "what happened while I was in my meeting?"
```

**Push extensions:**
- **Notification watcher** — captures system notifications for later review
- **Clipboard watcher** — captures clipboard history (with privacy controls)
- **File watcher** — detects when files change in watched directories
- **Process watcher** — detects when long-running commands finish

**The insight:** Right now Pointer only reacts to user input. Push extensions let it react to system events. This is how you get "Oh, your deploy just failed. Want me to look at the logs?"

---

## 10. The "Context Sandwich" Pattern

**Current modes:**
- Drawer (panel at screen edge)
- Inline (type into active app)
- Quick (notification)
- Clipboard (paste elsewhere)

**Missing — The context sandwich:**

```
Flow:
1. User selects text in any app
2. Presses hotkey
3. AI writes the response DIRECTLY BELOW the selected text
   → Not in a panel. Not in a notification. Right there, right below.
   → Formatted as: [Pointer analysis] ← collapsible
   → The response is inserted into the app as if you typed it

```

**Example in VS Code:**
```javascript
// Before — selected text:
function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}

// After — hotkey pressed, AI response inserted below:
function calculateTotal(items) {
  return items.reduce((sum, item) => sum + item.price, 0);
}
// [Pointer] This function sums item prices but doesn't handle:
// - items being null or undefined
// - item.price being missing (returns NaN)
// - floating-point rounding errors
// Consider adding: items?.filter(i => i?.price != null)...
```

**Why this is different from Inline mode:** Inline replaces or appends to the selection. The sandwich inserts BELOW with a clear visual boundary (the comment marker). It's non-destructive, visible, and removable.

**Implementation:** Same mechanism as Inline (keystroke injection) but with a structured format: `\n// [Pointer] <analysis>\n` or `\n<!-- Pointer: -->\n`. Works in any text editor, any chat app, any text field.

---

## 11. The Provider Is a Black Box

**Current:** Pointer pipes context to the provider and renders the output. It has no idea what the provider is doing.

**What if Pointer could introspect the provider?**

- "The provider is thinking about your error. It just queried its knowledge base for similar issues."
- "The provider found 3 relevant documents. It's synthesizing an answer."
- "The provider is uncertain about this answer (confidence: 0.4). Want more information?"

**Implementation:** If the provider outputs intermediate steps (thinking, search results, tool calls), Pointer could catch them and show a "thinking" indicator or intermediate results.

**Why this matters:** AI responses feel like magic. Showing intermediate steps builds trust and gives the user insight into why the AI answered the way it did.

---

## Priority Matrix

> Concrete designs for the top-priority items are in [`three-blind-spots.md`](three-blind-spots.md): annotated screenshot (AI pointing back), privacy zones + capture log + air-gap, and the Tool vs Layer architecture decision.

| Idea | Impact | Effort | Risk | Phase |
|---|---|---|---|---|
| Privacy zones | High | Low | None | Now |
| Temporal context (last N seconds) | High | Medium | Privacy | Next |
| **AI pointing back at screen** | **Very High** | **~4h** | **Coordinate drift** | **[See design](three-blind-spots.md#1-ai-pointing-back-at-screen)** |
| Context sandwich (insert below selection) | High | Medium | Keystroke safety | Next |
| Proactive context hints | Medium | Low | Polling overhead | Now |
| Push extensions (notifications, clipboard) | Medium | Medium | Daemon creep | Later |
| **Privacy air-gap (local model)** | **High** | **~8h total** | **Performance** | **[See design](three-blind-spots.md#2-privacy-as-moat)** |
| Pointer SDK (structured app context) | Very High | High | Adoption | Later |
| Context graph (related captures) | Medium | Low | Buffer extension | Now |
| Workflow learning | High | High | User acceptance | Later |
| Provider introspection | Medium | Medium | Non-standard | Later |
| Multi-user sharing | High | High | Auth, sync | Later |
| Capture log / trust dashboard | Medium | Low | Easy | Now |

---

## The Big Question

**Is Pointer a tool you invoke, or a layer that runs alongside you?**

- If it's a **tool** (hotkey → capture → done): we're building the fastest context-aware AI query tool. Keep it simple, no daemon, explicit invocation.
- If it's a **layer** (always watching, proactive, learning): we're building an AI co-pilot for your entire desktop. Daemon needed. Privacy becomes the #1 concern.

**Current design:** Tool.
**These ideas push it toward:** Layer.

The choice determines the entire architecture. We should make it consciously, not accidentally.
