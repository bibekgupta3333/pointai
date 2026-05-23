# User Behavior Patterns

Pointer is designed around **micro-moments of friction**: the small moments where a user pauses, squints, hesitates, or thinks, "What does this mean?"

## How to Use Pointer

### Manual Trigger (Primary) — Option+Space

Select text in **any app** (Chrome, VS Code, Notes, Terminal, Slack, Safari) and press **Option+Space**:

```
Select text → Option+Space → Popup shows text + AI actions → Click or Ask
```

This is the **primary** interaction. It works universally because Pointer simulates Cmd+C to read the selection via clipboard, bypassing per-app Accessibility API inconsistencies.

### What Happens

When you press Option+Space:

1. Pointer silently copies your selection (Cmd+C) → reads clipboard → restores original clipboard
2. A popup appears near your cursor showing:
   - **Selected text** in a card
   - **AI suggestion chips** (Summarize, Explain, Fix grammar, etc.)
   - **"Ask Pointer..."** button to open the full chat panel
3. Click a chip → AI executes the action
4. Click "Ask Pointer..." → opens the full panel for conversation

### Auto-Detection (Passive)

Pointer also passively monitors the frontmost app via polling (every 300ms). When it detects text selection changes, it shows a compact chip bar (without the text card). This works via multiple fallback strategies:

- **Clipboard** (primary) — Cmd+C simulation, works in all apps
- **AX API** (fallback) — focused element → window → deep child → app-level
- **Mouse position** (bounds fallback) — popup positions near cursor

---

## Core Behaviors

### 1. Confusion Moment

The user sees something they do not understand.

```
error / unfamiliar text / code / warning → select → Option+Space → [Explain]
```

**Examples**: Terminal error, browser console error, AWS permission error, Kubernetes failure, unknown config value, unfamiliar code block, system dialog.

**UX Goal**: Pointer is the reflex for "I don't understand this."

### 2. Fix Moment

The user wants text or code fixed in-place.

```
text / code with issues → select → Option+Space → [Fix grammar] / [Fix code]
```

Pointer rewrites the selected text inline (for edit actions) or opens the panel.

**UX Goal**: Pointer is the reflex for "Fix this."

### 3. Decision Moment

The user understands the text but does not know what to do next.

```
alert / warning / log / PR comment → select → Option+Space → [Next step]
```

**UX Goal**: Pointer is the reflex for "What should I do next?"

### 4. Rewrite Moment

The user sees or writes text and wants a better version.

```
message / email / comment / ticket → select → Option+Space → [Improve writing]
```

**UX Goal**: Pointer is the reflex for "Help me say this better."

### 5. Learning Moment

The user wants quick understanding without leaving the current app.

```
code / docs / article / paragraph → select → Option+Space → [Explain] / [Summarize]
```

**UX Goal**: Pointer is the reflex for "Teach me this quickly."

### 6. Action Moment

The user needs a command, fix, or concrete next step.

```
error / task / instruction → select → Option+Space → [Give command]
```

**UX Goal**: Pointer is the reflex for "Give me the exact next action."

---

## Popup Layout

When triggered (Option+Space or auto-detect):

```
┌──────────────────────────────────┐
│ Selected text                    │  ← card (only for Option+Space trigger)
│ "AccessDeniedException: User is  │
│  not authorized..."              │
├──────────────────────────────────┤
│ [Explain] [Summarize] [Fix it]   │  ← AI suggestion chips
├──────────────────────────────────┤
│ 🔍 Ask Pointer...                │  ← opens full panel
└──────────────────────────────────┘
```

The popup window auto-resizes to fit content. Press **Escape** to dismiss. Auto-hides after 10 seconds of inactivity.

## Full Panel Layout

When you click "Ask Pointer..." or send a follow-up:

```
┌──────────────────────────────────┐
│ Pointer  ─── provider: opencode  │
├──────────────────────────────────┤
│ Chrome — "AccessDeniedException" │  ← context card
├──────────────────────────────────┤
│ Ready                            │
├──────────────────────────────────┤
│ 💬 Here's what this error means: │  ← assistant response
│ ...                              │
├──────────────────────────────────┤
│ [Explain this] [Fix it] [Summ..] │  ← suggested follow-ups
├──────────────────────────────────┤
│ Ask Pointer...            ──▶   │  ← composer
└──────────────────────────────────┘
```

## The Core Habit

> Whenever I pause on something on screen, I can press **Option+Space** and Pointer helps without leaving my work.

That is the core behavior loop.
