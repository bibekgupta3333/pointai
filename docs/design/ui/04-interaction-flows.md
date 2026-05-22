# 04 — Interaction Flows

## Flow 1 — Text Drawer

```txt
1. User selects text in any app
2. User presses Option+Space
3. Pointer captures:
   - active app
   - selected text or clipboard fallback
   - cursor position
4. Panel blooms near cursor
5. Context card confirms what was captured
6. Thinking state starts immediately
7. Provider response replaces spinner
8. Suggestions + composer appear
9. User can ask follow-up, copy, replay, close
```

### UI States

| Moment | Panel State |
|---|---|
| Hotkey detected | opening bloom |
| Context captured | context card visible |
| Provider running | orange/warm thinking rim |
| Response received | ready rim flash |
| Follow-up available | composer focused or ready |

## Flow 2 — Region Drawer

```txt
1. User presses Option+R
2. macOS screencapture crosshair appears
3. User drags region
4. Pointer stores image path
5. Panel opens outside region if possible
6. Context card shows image thumbnail
7. Provider analyzes image/text prompt
8. Result appears with image context preserved
```

### Region UX Requirements

- If user cancels screenshot, show no panel or show small toast only.
- If image is captured, always show thumbnail.
- Add `Open image` action for debugging/trust.
- If provider cannot accept image, state limitation clearly:
  - `Screenshot captured, but this provider currently received only the prompt text.`

## Flow 3 — Replay

```txt
1. User clicks Replay inside the panel
2. Pointer reads ~/.pointer/drawer/last-result.json
3. Panel opens at previous or cursor position
4. Header says Replaying
5. Full previous context/result appears
6. Composer allows continuation if provider/session is available
```

### Replay UI

- Show timestamp: `Replayed from 3:42 PM`
- Show original app/context.
- Offer `New capture` action.

## Flow 4 — Follow-up

```txt
1. User types in composer
2. User presses Enter
3. User message appears immediately
4. Provider status changes to Thinking
5. Response streams or updates when complete
6. Conversation remains in same panel
```

### Follow-up Requirements

- Preserve original context unless user replaces it.
- Show a small `Using original Chrome selection` chip.
- Allow `Attach current selection` later.

## Flow 5 — Empty or Failed Capture

```txt
1. User invokes Pointer
2. No text selected and clipboard empty
3. Panel opens with empty state
4. User chooses:
   - Capture region
   - Use clipboard
   - Ask without context
   - Replay last
```

### Empty State Copy

```txt
Nothing selected yet
Select text, capture a region, or ask Pointer a general question.
```

## Flow 6 — Provider Error

```txt
1. Panel has valid context
2. Provider command fails or times out
3. Error card replaces thinking state
4. User can retry, switch provider, or copy debug info
```

### Error UX Rules

- Never leave infinite spinner.
- Always show what context was captured.
- Always provide at least one recovery action.
- Debug details should be collapsed by default.

## Flow 7 — Quick Suggested Action

```txt
1. AI response appears
2. Suggestions appear under response
3. User clicks “Give exact fix”
4. Follow-up sends automatically with original context
5. New answer appears in same conversation
```

### Suggestion Generation Rules

For first version, suggestions can be deterministic based on mode/context:

```txt
Text + code-like content:
[Explain] [Find bug] [Refactor] [Add tests]

Text + error-like content:
[Root cause] [Exact fix] [Command] [Explain simply]

Region:
[Summarize] [Find issue] [Describe image] [What changed?]

Generic text:
[Summarize] [Rewrite] [Action items] [Explain simply]
```

## Flow 8 — Closing and Persistence

```txt
1. User presses Cmd+W or close button
2. Panel closes immediately
3. Last result remains in ~/.pointer/drawer/last-result.json
4. Replay can restore later
```

### Persistence UX

Footer copy:

```txt
Saved locally · Replay from panel
```

## Flow 9 — Privacy Moment

For first-time or sensitive captures, show a subtle privacy note.

```txt
Captured locally
Pointer stores temporary context in ~/.pointer and sends it only to your selected provider.
```

Do not show this as a blocking modal unless future settings require explicit approval.

## Flow 10 — Docking

Future dock behavior:

```txt
1. User opens dock menu
2. Chooses Left / Right / Cursor / Remember
3. Panel slides to selected edge
4. Setting is remembered locally
```

### Docking Defaults

- Default: near cursor with smart offset.
- If cursor is right half: panel opens left of cursor.
- If cursor is left half: panel opens right of cursor.
- Keep fully inside visible screen bounds.
