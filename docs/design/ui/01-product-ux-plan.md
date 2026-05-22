# 01 — Product UX Plan

## Product Positioning

Pointer is a **desktop AI sidecar** that knows what the user is looking at. It should not feel like another chat window. It should feel like a contextual layer that attaches to the user's current focus.

### Core Promise

> “I see what you selected. Ask me anything about it.”

### Primary Use Cases

| Situation | User Need | Pointer UI Response |
|---|---|---|
| Error message in browser/terminal | Explain and suggest next steps | Compact answer with cause, fix, commands |
| Code selection | Explain, refactor, find bug | Code-aware response with snippets |
| Slack/email/chat text | Draft reply or summarize intent | Tone controls and copy action |
| Chart/dashboard/region | Explain visual trend | Image preview, observations, confidence |
| Long text/article | Summarize or extract action items | Structured summary with bullets |
| Previous result | Reopen and continue | Replay card with timestamp/context |

### Behavioral Target

Pointer should become the user's reflex for **micro-moments of friction**:

```txt
“I don’t understand this” → select → Pointer
“What should I do next?” → select → Pointer
“Help me reply” → select → Pointer
“Teach me this quickly” → select → Pointer
“Give me the exact command” → select → Pointer
“Look at this part of my screen” → capture region → Pointer
```

The product should not only answer automatically. It should expose likely next actions based on the captured context. See [`../../guides/user-behavior-patterns.md`](../../guides/user-behavior-patterns.md) for the full behavior model.

## Design Principles

### 1. Context First, Chat Second

The first thing users need is proof that Pointer captured the right thing.

Every panel should show:

- active app
- selected text or image thumbnail
- capture mode
- provider name
- timestamp or freshness

### 2. Fast Before Fancy

The panel must appear immediately with a processing state. Waiting for the provider before showing UI makes Pointer feel broken.

Target perception:

```txt
0–150ms   hotkey acknowledged
150–400ms panel appears
400ms+    processing state visible
result    smooth transition into answer
```

### 3. Stay Out of the Way

Pointer should sit near the edge or near the cursor, but never obscure the selected content when possible.

Default behavior:

- text mode: open beside cursor with smart offset
- region mode: open outside selected region when possible
- replay: open at previous dock location
- long responses: allow scrolling inside panel, not page/window expansion

### 4. Always Be Dismissible

A good desktop overlay must be easy to close.

Required exits:

- `Cmd+W` closes panel
- visible close button
- `Esc` collapses to mini mode
- click outside optionally dims/collapses, not destroys

### 5. Earn Trust With Transparency

Pointer reads desktop context. Users must understand what was captured.

Trust affordances:

- visible context chip: `Chrome · selected text · 342 chars`
- expandable “Captured context” drawer
- image preview for region mode
- provider chip: `via opencode`, `via codex`
- privacy line: `Stored locally in ~/.pointer`

### 6. Delight With Restraint

Use motion, glow, and sound only to communicate state. Avoid toy-like animations.

Use delight for:

- hotkey acknowledgment
- capture confirmation
- response ready
- copy success
- dock/collapse transitions

Avoid delight for:

- errors
- long-running provider calls
- repeated polling

## Engagement Model

Pointer should invite the next action. The response should never be a dead end.

### Suggested Follow-ups

After every response, show 2–4 contextual quick actions:

| Context | Suggested Actions |
|---|---|
| Error | `Explain root cause`, `Give exact fix`, `Search docs`, `Draft command` |
| Code | `Explain simpler`, `Find bug`, `Refactor`, `Add tests` |
| Chat/email | `Draft reply`, `Make shorter`, `Change tone`, `Extract tasks` |
| Chart/image | `Summarize trend`, `Find anomaly`, `Explain axes`, `What changed?` |
| Article/text | `Summarize`, `Bullet points`, `ELI5`, `Action items` |

### Conversational Momentum

The input should feel ready but not demanding:

```txt
Ask a follow-up…
```

When context exists:

```txt
Ask about this Chrome selection…
```

When region exists:

```txt
Ask about this screenshot…
```

## Panel Personality

Pointer should feel:

- **calm** — not loud or modal
- **sharp** — understands technical context
- **local** — clear about files and providers
- **helpful** — suggests next actions
- **premium** — glass, depth, intentional motion

Avoid:

- generic chatbot chrome
- huge headers
- excessive gradients
- hidden context capture
- unbounded text blobs

## UX Metrics

Use these as product quality checks:

| Metric | Target |
|---|---|
| Time to visible panel | < 400ms |
| Time to captured-context confirmation | < 500ms |
| User can identify captured context | Always |
| User can close panel | One action |
| User can continue conversation | Always after a result |
| User can copy useful output | One click |
| Error is understandable | Plain language + recovery action |

## Experience North Star

A first-time user should say:

> “It understood exactly what I was pointing at, and I didn’t have to leave my work.”
