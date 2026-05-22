# User Behavior Patterns

Pointer should be designed around **micro-moments of friction**: the small moments where a user pauses, squints, hesitates, or thinks, “What does this mean?”

The core habit we want to create is:

```txt
When something on screen creates friction → select it → press Option+Space → act on Pointer’s suggestions
```

## Primary Behavior Loop

```txt
Notice something → Select/capture it → Invoke Pointer → Choose next action → Continue working
```

Pointer should not feel like “open another AI chat.” It should feel like an instant contextual action layer attached to the user’s current focus.

---

# Best User Behaviors for Pointer

## 1. Confusion Moment

The user sees something they do not understand.

```txt
error / unfamiliar text / code / warning → select → Pointer explains
```

### Examples

- Terminal error
- Browser console error
- AWS permission error
- Kubernetes failure
- Unknown config value
- Unfamiliar code block
- System dialog

### Good Pointer Actions

```txt
[Explain this]
[Root cause]
[Exact fix]
[Explain simply]
```

### UX Goal

Make Pointer the reflex for:

> “I don’t understand this.”

---

## 2. Decision Moment

The user understands the text, but does not know what to do next.

```txt
alert / warning / log / PR comment → select → Pointer recommends next step
```

### Examples

- “Is this warning serious?”
- “Should I retry or rollback?”
- “What should I check first?”
- “Is this PR comment blocking?”
- “What is the safest next command?”

### Good Pointer Actions

```txt
[What should I do?]
[Risk level]
[Next step]
[Checklist]
```

### UX Goal

Make Pointer the reflex for:

> “What should I do next?”

---

## 3. Rewrite Moment

The user sees or writes text and wants a better version.

```txt
message / email / comment / ticket → select → Pointer rewrites or drafts
```

### Examples

- Slack message
- Email reply
- Customer support ticket
- PR review comment
- Incident update
- Meeting note

### Good Pointer Actions

```txt
[Draft reply]
[Make shorter]
[More professional]
[Friendlier tone]
```

### UX Goal

Make Pointer the reflex for:

> “Help me say this better.”

---

## 4. Learning Moment

The user wants quick understanding without leaving the current app.

```txt
code / docs / article / paragraph → select → Pointer teaches quickly
```

### Examples

- API documentation
- Code function
- Legal/technical paragraph
- Architecture text
- Database query
- Config file

### Good Pointer Actions

```txt
[Explain]
[Summarize]
[ELI5]
[Key points]
```

### UX Goal

Make Pointer the reflex for:

> “Teach me this quickly.”

---

## 5. Action Moment

The user needs a command, fix, or concrete next step.

```txt
error / task / instruction → select → Pointer gives actionable output
```

### Examples

- npm install failure
- Git conflict
- AWS IAM error
- Docker build issue
- kubectl error
- CI/CD failure

### Good Pointer Actions

```txt
[Give command]
[Step-by-step]
[Fix safely]
[Verify fix]
```

### UX Goal

Make Pointer the reflex for:

> “Give me the exact next action.”

---

## 6. Visual Inspection Moment

The user sees something visual that cannot be captured well as text.

```txt
chart / dashboard / dialog / design → Option+R → Pointer analyzes region
```

### Examples

- CloudWatch graph
- Dashboard anomaly
- Error dialog
- UI mockup
- Screenshot in a browser
- Table/chart

### Good Pointer Actions

```txt
[Describe this]
[Find anomaly]
[Summarize trend]
[What changed?]
```

### UX Goal

Make Pointer the reflex for:

> “Look at this part of my screen.”

---

# Context-Aware Suggestions

Pointer should not always show the same buttons. Suggestions should adapt to what was captured.

## Error-like Text

Trigger signals:

- `Error`
- `Exception`
- `failed`
- `denied`
- stack traces
- exit codes
- HTTP 4xx/5xx

Suggested actions:

```txt
[Root cause]
[Exact fix]
[Give command]
[Explain simply]
```

## Code-like Text

Trigger signals:

- braces, imports, functions
- file paths
- stack frames
- syntax keywords

Suggested actions:

```txt
[Explain]
[Find bug]
[Refactor]
[Add tests]
```

## Message-like Text

Trigger signals:

- conversational text
- email formatting
- questions from another person
- Slack/Teams tone

Suggested actions:

```txt
[Draft reply]
[Make shorter]
[Change tone]
[Extract tasks]
```

## Long Informational Text

Trigger signals:

- long paragraphs
- docs/articles
- policy text
- meeting notes

Suggested actions:

```txt
[Summarize]
[Key points]
[Action items]
[ELI5]
```

## Region/Image Capture

Suggested actions:

```txt
[Describe]
[Find issue]
[Summarize trend]
[What should I do?]
```

---

# Product Design Implication

The first version of Pointer can answer automatically, but the stronger product behavior is a **context action menu + conversation**.

Instead of only:

```txt
select text → Pointer explains it
```

Design toward:

```txt
select text → Pointer shows context + likely actions → user chooses/explores → conversation continues
```

## Recommended Default Panel Layout

```txt
Pointer captured this from Chrome
“AccessDeniedException: User is not authorized…”

Suggested actions:
[Root cause] [Exact fix] [Give command] [Explain simply]

Answer:
...

Ask a follow-up…
```

## Habit to Build

The user should learn:

> Whenever I pause on something on screen, I can ask Pointer without leaving my work.

That is the core behavior loop.
