# Pointer App — Manual QA Checklist

## 1. Window Management
- [ ] **Drag window** by the title bar (header area with "Pointer" brand text)
- [ ] **Close** (red traffic dot) — hides the window, app stays running in background
- [ ] **Minimize** (yellow traffic dot) — minimizes to dock
- **Toggle maximize** (green traffic dot) — toggles normal/maximized

## 2. Chat — Basic Flow
- [ ] **App launches** to main panel (empty state with keyboard shortcut hints)
- [ ] **Type a message** in the textarea and press Enter to send
- [ ] **Shift+Enter** inserts a new line (doesn't send)
- [ ] **Streaming response** appears character by character with blinking cursor
- [ ] **Cancel/Stop button** appears during streaming — click to abort
- [ ] **Suggested action chips** appear after response: "Explain this", "Fix it", "Summarize"
- [ ] **New chat button** (rotating arrow) resets conversation
- [ ] **Status strip** shows: gray (idle), blue pulsing (streaming), green (done), red (error)
- [ ] **Error card** appears on failure — shows Retry and Dismiss buttons

## 3. Text Selection + Suggestions (Alt+Space)
- [ ] Select text in **any app**, press **Alt+Space**
- [ ] Contextual suggestion chips pop up:
  - _Error text_ → "Fix this error", "Explain this error"
  - _Code_ → "Refactor this code", "Explain this code", "Add tests"
  - _URL_ → "Open in browser", "Summarize link"
  - _API key_ → "Regenerate this key"
  - _Email_ → "Send email", "Explain this email"
  - _Tech jargon_ → "Explain this term"
  - _Fallback_ → "Summarize", "Explain", "Translate", "Improve writing"
- [ ] Click a chip → AI response shown in main panel
- [ ] **"Ask Pointer..."** button sends full text to chat panel
- [ ] Suggestion popup **auto-hides after 10 seconds**
- [ ] **Escape** closes suggestion popup

## 4. Provider Management
- [ ] **Provider selector** (in header) shows all 6 providers with status dots:
  - Green = ready, Yellow = needs key, Gray = unavailable
- [ ] Switch providers by selecting from dropdown
- [ ] **Enter API key** for HTTP providers (ChatGPT, Claude, Gemini, OpenRouter)
- [ ] Key input shows: masked key, **Show/Hide toggle**, **Save** button, **Delete** button
- [ ] Key sourced from env var shows "Env" badge
- [ ] **Model picker** — switch models per provider, shows context window size
- [ ] "Agent" tag on agent-capable models

## 5. Provider Failover
- [ ] If primary provider is unavailable, it falls back:
  - OpenCode → Codex → ChatGPT → Claude
  - Codex → OpenCode → ChatGPT → Claude
  - ChatGPT → Claude → Gemini
  - Claude → ChatGPT → Gemini
  - Gemini → ChatGPT → Claude

## 6. Screenshot Capture
- [ ] Press **Option+R** → drag to select a screen region
- [ ] Screenshot appears as context in the chat
- [ ] Ask questions about the screenshot image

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
