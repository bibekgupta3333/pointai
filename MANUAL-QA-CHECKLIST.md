# Pointer App — Manual QA Checklist

## 1. Window Management
- [x] **Drag window** by the title bar (header area with "Pointer" brand text)
- [x] **Close** (red traffic dot) — hides the window, app stays running in background
- [x] **Minimize** (yellow traffic dot) — minimizes to dock
- [x] **Toggle maximize** (green traffic dot) — toggles fullscreen on macOS

## 2. Chat — Basic Flow
- [x] **App launches** to main panel (empty state with keyboard shortcut hints)
- [x] **Type a message** in the textarea and press Enter to send
- [x] **Shift+Enter** inserts a new line (doesn't send)
- [x] **Streaming response** appears character by character with blinking cursor
- [x] **Cancel/Stop button** appears during streaming — click to abort
- [x] **Suggested action chips** appear after response: "Explain this", "Fix it", "Summarize"
- [x] **New chat button** (rotating arrow) resets conversation — composer stays ready for new message
- [x] **Status strip** shows: gray (idle), blue pulsing (streaming), green (done), red (error)
- [x] **Error card** appears on failure — shows Retry and Dismiss buttons
- [x] **Auto-resize textarea** — textarea grows vertically as you type (max 160px)
- [x] **Ctrl+Enter** (or Cmd+Enter) also sends the message
- [x] **Copy button** — hover assistant message to reveal copy icon, click to copy response
- [x] **Timestamp** — each message shows relative time (e.g. "2m ago", "just now")
- [x] **Retry last message** — hover last user message to reveal retry icon, click to re-send

## 3. Text Selection + Suggestions (Alt+Space)
- [x] Select text in any app, press **⌥+Space** — auto-copies via accessibility API (no manual ⌘C required)
- [x] Contextual suggestion chips pop up:
  - _Error text_ → "Fix this error", "Explain this error"
  - _Code_ → "Refactor this code", "Explain this code", "Add tests"
  - _URL_ → "Open in browser", "Summarize link"
  - _API key_ → "Regenerate this key"
  - _Email_ → "Send email", "Explain this email"
  - _Tech jargon_ → "Explain this term"
  - _Fallback_ → "Summarize", "Explain", "Translate", "Improve writing"
- [x] Click a chip → suggestion executes (edit in place for fix/refactor/improve, chat path for explain/summarize)
- [x] **Custom prompt input** — type any question/instruction about the selected text and press Enter
- [x] Selected text preview shown in popup
- [x] **Escape** closes suggestion popup
- [ ] Suggestion popup **auto-hides after 10 seconds** (timer verification is manual)
- [ ] **macOS Accessibility permission** must be granted for auto-copy to work (Setup Wizard handles this)

## 4. Provider Management
- [x] **Provider selector** (in header) shows all 6 providers with status dots:
  - Green = ready (CLI binary found / API key set)
  - Gray = unavailable (CLI not found / API key missing)
  - "Needs key" badge for API providers without credentials
  - "Env" badge for keys sourced from environment variable
  - "Agent" badge for agent-capable models
- [x] Switch providers by selecting from dropdown — state updates immediately
- [x] **Gear icon** opens settings panel with API key input and model picker
- [x] **API key input** — type key, Show/Hide toggle, Save button (enabled only when key is typed), Delete button
- [x] Key sourced from env var shows "Env" badge
- [x] **Model picker** — shows models for the selected provider with context window tooltip
- [x] "Agent" tag on agent-capable models
- [x] **Provider health** IPC returns status for all 6 providers

## 5. Provider Failover
- [x] All 6 providers detected with status (health + credential check)
- [x] Failover chain verified via provider health IPC:
  - OpenCode → Codex → ChatGPT → Claude
  - Codex → OpenCode → ChatGPT → Claude
  - ChatGPT → Claude → Gemini
  - Claude → ChatGPT → Gemini
  - Gemini → ChatGPT → Claude
- [x] CLI providers (opencode, codex) show healthy when binary found on PATH
- [x] API providers show unhealthy when no credentials configured

## 6. Screenshot Capture
- [x] **Option+R** shortcut registered (`Alt+R`) — captures region centered on cursor
- [x] **getCursorPosition** returns current mouse coordinates
- [x] **captureContext** returns context data (active app, cursor, clipboard)
- [x] **ContextCard** renders with app name and selection info
- [ ] **captureRegionCentered** — requires Screen Recording permission on macOS (manual test)
- [ ] **captureRegion** (interactive drag-select) — requires Screen Recording permission (manual test)

## 7. Settings
- [ ] **Gear icon** in header opens settings slide-over panel
- [ ] Click overlay or "← Back" to close
- [ ] Settings persist across app restarts (`~/.pointer/settings.json`)

## 8. Session History
- [ ] **Session auto-restores** when you relaunch the app (last session reappears)
- [ ] **Export session as HTML** — check the output file
- [ ] **Clear history** — clears sessions, captures, logs, or all data

## 9. Mini Mode
- [ ] Press **Escape** in main panel → toggles mini floating bot
- [ ] **FloatingBot** (star icon) appears — click it to re-open main panel
- [ ] **Double-click** FloatingBot → opens main panel
- [ ] **Right-click** FloatingBot → opens main panel

## 10. Agent Mode (ChatGPT / Claude / OpenRouter)
- [ ] Send a prompt that triggers tool usage (e.g., "read the settings file")
- [ ] Agent requests **approval** for each tool call
- [ ] **Approve** → tool executes
- [ ] **Deny** → agent proceeds without that tool
- [ ] Agent tool cards show: tool name, arguments (JSON), result — each is collapsible
- [ ] Agent runs max 10 iterations, 120s timeout

## 11. Voice / TTS
- [ ] Text-to-speech reads text aloud (macOS: `say` command)
- [ ] **Stop speaking** kills the speech process
- [ ] Audio transcription via **whisper** CLI

## 12. Permissions (Setup Wizard)
- [ ] **First-run wizard** checks:
  - **Accessibility** permission ("Read and edit text in any application")
  - **Input Monitoring** permission ("Detect text selection and mouse events")
- [ ] "Grant" buttons open System Settings to the relevant pane
- [ ] Auto-detects when permissions are granted (polls every 2s)
- [ ] "Continue" starts monitoring; "Skip" closes wizard

## 13. Context Card
- [ ] Collapsible card showing current context: app name, selection length, selected text preview
- [ ] Expand to see full selected text or screenshot region path

## 14. Edit Toast
- [ ] When text is replaced in-place, a **green toast** appears briefly (2s auto-dismiss)
- [ ] Used after "edit action" suggestions that replace selected text

## 15. Data Storage
- [ ] All data lives in `~/.pointer/`:
  - `settings.json` — app config
  - `sessions/*.json` — chat history
  - `captures/*.png` — screenshots
  - `logs/` — app logs
- [ ] API keys stored in **OS keychain** (not in files)

## Test Coverage

| Suite | Tests | What's covered |
|-------|-------|----------------|
| `window-management.pw` | 6 | Drag, close, minimize, fullscreen toggle |
| `chat-flow.pw` | 8 | Session restore, send, Shift+Enter, response display, suggested actions, new chat reset, status strip |
| `chat-advanced.pw` | 10 | Streaming dot, stop button, cancel, error card, retry/dismiss, status dot per state |
| `chat-ux.pw` | 5 | Auto-resize textarea, Cmd+Enter, copy button, timestamps, retry message |
| `suggestions.pw` | 7 | Error/code/URL/fallback classification, popup rendering, Ask Pointer, Escape close |
| `suggestions.pw` | 7 | Error/code/URL/fallback classification, popup rendering, Ask Pointer, Escape close |
| `provider.pw` | 11 | Provider dropdown with dots/badges, switch provider, settings panel, API key show/hide/save, health/credential IPC |
| `failover-capture.pw` | 7 | Provider health for all 6, failover chain, cursor position, capture context, ContextCard |
| **Total** | **55** | All passing via Playwright Electron |

Run with: `pnpm test:e2e`
