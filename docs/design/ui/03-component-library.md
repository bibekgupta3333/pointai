# 03 — Component Library

This document defines the UI components for Pointer’s floating drawer and related modes.

## 1. Pointer Panel Shell

The outer container that appears in the Tauri transparent window.

### Anatomy

```txt
┌────────────────────────────────────┐
│ Header                             │
│ Context Card                       │
│ Conversation / Result Area         │
│ Suggested Actions                  │
│ Composer                           │
│ Footer / Privacy / Provider status │
└────────────────────────────────────┘
```

### Requirements

- Width: 420–460px default.
- Max height: 70–80vh.
- Rounded glass surface.
- Scroll inside content area only.
- Can collapse to mini mode.
- Future: dock left/right/top/bottom.

### States

| State | Visual |
|---|---|
| Opening | scale/fade bloom |
| Idle | subtle accent rim |
| Thinking | warm animated rim + spinner |
| Complete | mint rim flash once |
| Error | red rim + recovery card |
| Collapsed | small pill with Pointer icon and status |

## 2. Header Bar

### Purpose

Gives identity, provider status, and window controls without consuming space.

### Anatomy

```txt
[Pointer glyph] Pointer     [via opencode] [⋯] [×]
```

### Elements

- Product mark: Pointer glyph + `Pointer`
- Provider chip: `via opencode`, `via codex`, `offline`
- Overflow menu: provider, dock, privacy, replay
- Close button

### Header Rules

- Header height should stay under 40px.
- Provider chip must be visible in all result states.
- Close target at least 28×28px.

## 3. Context Card

The most important trust component.

### Text Capture Version

```txt
Chrome · Text selection · 342 chars · 2s ago
“AccessDeniedException: User is not authorized…”
[expand]
```

### Region Capture Version

```txt
Chrome · Screen region · 1440×820 · 2s ago
[thumbnail preview]
[open image] [replace context]
```

### Context Card Rules

- Always visible when context exists.
- Truncate text to 2–4 lines by default.
- Expandable for full captured text.
- Show empty/clipboard fallback clearly:
  - `No active text selection. Using clipboard.`
  - `No context captured. Ask a general question.`

## 4. Status Strip

Small state indicator below header or inside context card.

### Labels

| State | Label |
|---|---|
| Capturing | `Capturing context…` |
| Thinking | `Thinking via opencode…` |
| Streaming | `Writing response…` |
| Complete | `Ready` |
| Error | `Needs attention` |
| Replaying | `Replaying last conversation` |

## 5. Conversation Area

### Message Types

| Type | Visual Treatment |
|---|---|
| User/context query | compact right or neutral block |
| AI answer | primary readable block |
| System | small muted event line |
| Error | red-tinted card with action |
| Tool/provider event | collapsible muted row |

### AI Response Formatting

Pointer responses should be scan-friendly:

- short intro
- bullets
- code blocks
- “Next steps” section when relevant
- copy buttons for code/commands

### Recommended Answer Layout for Errors

```txt
What it means
- ...

Likely cause
- ...

Try this
1. ...
2. ...

Command
[copy] aws iam ...
```

## 6. Suggested Actions

Context-aware chips displayed after a response. These are central to Pointer's behavior loop: the user should be able to move from captured context to useful action without thinking about prompt wording.

```txt
[Explain simpler] [Give exact fix] [Draft reply] [Copy answer]
```

### Action Sets by User Behavior

| Behavior | Suggested Actions |
|---|---|
| Confusion moment | `[Explain this]` `[Root cause]` `[Exact fix]` `[Explain simply]` |
| Decision moment | `[What should I do?]` `[Risk level]` `[Next step]` `[Checklist]` |
| Rewrite moment | `[Draft reply]` `[Make shorter]` `[More professional]` `[Friendlier tone]` |
| Learning moment | `[Explain]` `[Summarize]` `[ELI5]` `[Key points]` |
| Action moment | `[Give command]` `[Step-by-step]` `[Fix safely]` `[Verify fix]` |
| Visual inspection moment | `[Describe this]` `[Find anomaly]` `[Summarize trend]` `[What changed?]` |

See [`../../guides/user-behavior-patterns.md`](../../guides/user-behavior-patterns.md) for the full behavior taxonomy.

### Rules

- 2–4 suggestions max.
- Use verbs.
- Keep under 22 characters where possible.
- Never block the composer.
- On click, insert/send follow-up depending on setting.

## 7. Composer

Input area for follow-up questions.

### Anatomy

```txt
┌────────────────────────────┐
│ Ask about this selection…  │ [Send]
└────────────────────────────┘
```

### Behavior

- `Enter` sends.
- `Shift+Enter` newline.
- `Esc` collapses panel.
- Disabled while no provider is available, but still allows copy/replay.

### Placeholder Variants

| Context | Placeholder |
|---|---|
| Text | `Ask about this selection…` |
| Region | `Ask about this screenshot…` |
| Error result | `Ask for a fix, command, or explanation…` |
| Generic | `Ask Pointer…` |

## 8. Action Buttons

### Primary Send Button

- Accent background.
- Disabled if empty or provider busy.
- Loading spinner while queued.

### Secondary Buttons

- Copy
- Regenerate
- New capture
- Replay
- Dock
- Open full result

## 9. Error Card

Errors must be useful, not technical dumps.

### Anatomy

```txt
Couldn’t reach opencode
The provider command failed or timed out.

[Try again] [Switch provider] [Copy debug info]
```

### Common Errors

| Error | User Message | Action |
|---|---|---|
| Provider missing | `opencode is not installed or not in PATH.` | `Install guide`, `Use Codex` |
| Timeout | `The provider took too long.` | `Try again`, `Shorten context` |
| Empty capture | `No selected text was found.` | `Use clipboard`, `Capture region` |
| Panel file missing | `No drawer content yet.` | `Run Pointer again` |
| Permission | `macOS blocked screen/context access.` | `Open Privacy Settings` |

## 10. Mini Mode

A small persistent pill when panel is collapsed.

```txt
[↗ Pointer] Ready
```

### Uses

- preserve conversation without taking space
- show provider still thinking
- quick reopen

### States

| State | Pill Text |
|---|---|
| Thinking | `Pointer thinking…` |
| Ready | `Pointer ready` |
| Error | `Pointer needs attention` |

## 11. Toasts

Short-lived confirmations.

| Event | Toast |
|---|---|
| Copied | `Copied to clipboard` |
| Context replaced | `New context attached` |
| Replay loaded | `Last conversation restored` |
| Provider switched | `Now using Codex` |

## 12. Empty State

When opened without context:

```txt
Pointer is ready
Select text, capture a region, or ask a general question.

[Capture region] [Use clipboard] [Replay last]
```

## Component Priority

Implement in this order:

1. Panel shell + header
2. Context card
3. Thinking/result/error states
4. Composer
5. Suggested actions
6. Copy buttons
7. Mini mode
8. Dock controls
