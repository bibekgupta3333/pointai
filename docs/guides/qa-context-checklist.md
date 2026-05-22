# Context Capture QA Checklist

## Text Capture

| # | Test Case | Expected | Result |
|---|---|---|---|
| 1 | Select text in Terminal → `Option+Space` | Panel opens, shows Terminal + selected text in ContextCard |
| 2 | Select code in VS Code → `Option+Space` | Panel shows VS Code + code preview |
| 3 | Select text in Chrome address bar | Panel shows Chrome + URL text |
| 4 | No selection → `Option+Space` | Panel opens with empty context fallback ("No active text selection") |
| 5 | Copy text without selection → `Option+Space` | Panel uses clipboard content with "Text selection" label |
| 6 | Very long selection (10K+ chars) | Text truncated in preview, "Show all" expandable |
| 7 | Empty selection in non-text area (desktop) | Panel shows fallback, status strip shows idle |

## Region Capture

| # | Test Case | Expected | Result |
|---|---|---|---|
| 8 | `Option+R` → drag a region | Panel opens with Screenshot path + "image upload not supported" note |
| 9 | `Option+R` → Escape (cancel) | No panel, no crash |
| 10 | `Option+R` → click without drag | Minimal region captured |
| 11 | Full-screen region | Region captured, path shown |

## Conversation & Follow-up

| # | Test Case | Expected | Result |
|---|---|---|---|
| 12 | Send a follow-up in the composer | Message appears immediately (optimistic), provider streams response |
| 13 | `Enter` sends, `Shift+Enter` adds newline | Enter does not insert newline, Shift+Enter does |
| 14 | Click a suggested action chip | Chip text sent as follow-up, provider responds |
| 15 | Cancel during streaming | Cancel button appears, click stops provider, status returns to idle |
| 16 | Reset (clear button) | All messages cleared, context removed, back to empty state |

## Replay

| # | Test Case | Expected | Result |
|---|---|---|---|
| 17 | Close panel → reopen | Last session restored with all messages |
| 18 | Send follow-up after replay | Session uses restored sessionId, follow-up persisted |
| 19 | Replay with no session history | Panel shows empty state gracefully |

## Providers

| # | Test Case | Expected | Result |
|---|---|---|---|
| 20 | Switch provider via backend | Settings updated, next send_message uses new provider |
| 21 | Unavailable provider | Error card with "not available" message |
