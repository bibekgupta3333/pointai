# Manual Testing Checklist — Pointer v1.0

Build the app first:

```bash
npm run panel:dev              # development mode (HMR)
# or
npx tauri build                # production bundle
```

Reset permissions between test runs:

```bash
tccutil reset Accessibility com.pointer.panel
tccutil reset ListenEvent com.pointer.panel
```

---

## 1. Setup Wizard

- [ ] **First launch triggers setup**: Kill any running instance, launch the app. With accessibility permission revoked, the setup wizard window should appear (360×420, `?mode=setup`).
- [ ] **Permission cards visible**: Two cards shown — "Accessibility" and "Input Monitoring", each with title, description, hint path, and a "Grant" button.
- [ ] **Grant button opens System Settings**: Click "Grant" → System Settings opens to Privacy & Security pane.
- [ ] **Status updates after granting**: Grant permission in System Settings, return to Pointer, click "Continue" → wizard closes.
- [ ] **Skip works**: Click "Skip" → wizard closes, app continues in limited mode.
- [ ] **Permission re-check**: Close and re-launch after granting — wizard should NOT appear (trusted check passes).

---

## 2. Floating Bot

- [ ] **Bot visible on desktop**: A small 36×36 glass pill icon appears, always-on-top, positioned at right edge of screen by default.
- [ ] **Bot is draggable**: Click and drag the bot — it follows the mouse with `startDragging()`. Position is saved on `Moved` event.
- [ ] **Bot position persists**: Drag bot to a new position, close and re-launch the app — bot reappears at the saved position.
- [ ] **Single-click opens panel**: Click the bot → main chat panel opens (440×600) positioned near the bot.
- [ ] **Double-click opens panel**: Double-click the bot → same behavior (future: quick-chat mode).
- [ ] **Right-click hides bot**: Right-click the bot → the bot window hides (via `win.hide()`).
- [ ] **Hover glow**: Hover over bot → subtle scale-up + accent glow border.
- [ ] **Bot icon**: Star SVG icon, colored with `--accent` blue.

---

## 3. Main Chat Panel

- [ ] **Panel opens at correct position**: Click bot → panel appears near bot location, clamped to screen bounds.
- [ ] **Traffic light buttons work**: Red (close), yellow (minimize), green (zoom) — each does the expected window action.
- [ ] **Panel is draggable by header**: Click and drag the header area (excluding buttons and provider selector) — panel follows.
- [ ] **Empty state**: First launch shows empty state (no messages, no context).
- [ ] **Esc toggles mini mode**: Press Escape → panel collapses to 180×48 mini bar. Press again → restores to 440×600.
- [ ] **Mini mode position**: Mini mode is docked based on `DockMode` setting (left/right/cursor/floating).
- [ ] **Position saved on move**: Drag panel by header, close and re-launch — panel appears at saved position.

---

## 4. Provider & Credential Management

- [ ] **Provider selector shows options**: Dropdown in header shows available providers (opencode, codex, chatgpt, claude, gemini).
- [ ] **CLI providers detected**: `opencode` shows as available if `which opencode` succeeds. `codex` similarly.
- [ ] **API providers show credential status**: Providers without API keys show a yellow/red status indicator.
- [ ] **Settings panel opens**: Click gear icon → slide-over settings panel appears with "Provider Settings" header.
- [ ] **API key input works**: Enter an API key in the masked input → click Save → key stored in `~/.pointer/credentials/{provider}.key` with 0600 permissions.
- [ ] **API key is masked**: Saved key displays as `sk-***Ab12` (first 3 + last 4 chars).
- [ ] **Delete API key**: Click delete in settings → key file removed → credential status returns to "None".
- [ ] **Model picker**: After setting API key, model picker shows available models for that provider (e.g., gpt-4o, gpt-4o-mini for ChatGPT).
- [ ] **Switch provider**: Select a different provider in the dropdown → next message uses the new provider.
- [ ] **Provider ping**: Select a provider with valid API key → green status indicator (ping API call succeeded).

---

## 5. Chat / Send Message

- [ ] **Send a message**: Type "Hello" in the composer and press Enter → message appears in the chat list.
- [ ] **Streaming indicator**: While AI responds, status bar shows "Thinking..." with a pulsing blue dot.
- [ ] **Streaming message appears incrementally**: Response text appears chunk by chunk (SSE stream for HTTP providers).
- [ ] **Done state**: When response completes, status changes to "Ready", message is fully displayed.
- [ ] **Cancel mid-stream**: Click cancel or press Escape during streaming → provider is cancelled, state resets.
- [ ] **Send another message**: After response completes, type a follow-up message → new response starts.
- [ ] **Error handling**: Disconnect WiFi, send message → error card appears with retry button.
- [ ] **Suggested actions**: After first response, suggested action chips appear below ("Explain this", "Fix it", "Summarize").
- [ ] **Session persistence**: Close and re-launch panel → last session is replayed from `~/.pointer/sessions/`.
- [ ] **New chat**: Click reset (refresh icon) → clears messages, starts fresh session.

---

## 6. Agent Mode (Tool Calls)

- [ ] **Agent mode activates**: Send a message like "Fix the grammar in my selected text" → provider receives tool definitions.
- [ ] **Tool call visible**: AgentTurnCard shows "Tool: edit_selected_text → Replacing with corrected text... → Done".
- [ ] **Tool result appended**: After tool execution, AI continues with a response incorporating the tool result.
- [ ] **Multi-turn**: AI calls multiple tools in sequence (e.g., get_selected_text → edit_selected_text).
- [ ] **Max turns respected**: Agent loop stops after 10 turns with appropriate error if not resolved.
- [ ] **Cancel during agent**: Cancel mid-agent-turn → loop exits via cancel flag, state resets.
- [ ] **Fallback for non-agent providers**: Gemini (supports_agent: false) → returns "does not support agent mode" error.

---

## 7. Text Selection → Suggestion Popup

- [ ] **Select text in any app**: Open Notes, select some text → suggestion popup appears near the selection within ~300ms.
- [ ] **Popup positioned correctly**: Popup appears above the selection if space allows, below otherwise, centered horizontally.
- [ ] **Popup is non-focus-stealing**: Popup appears but the target app retains keyboard focus.
- [ ] **Suggestion chips match text**: Selecting "The quick brown fox" → chips include "Fix grammar", "Summarize", "Ask about this".
- [ ] **Code text detected**: Selecting code with `fn`, `def`, `function` → chips include "Explain code", "Fix code".
- [ ] **Short text**: Selecting <40 chars → chips include "Search web", "Ask about this".
- [ ] **Long text**: Selecting >120 chars → chips include "Summarize".
- [ ] **Non-ASCII text**: Selecting text in another language → chips include "Translate".
- [ ] **Esc dismisses popup**: Press Escape → popup hides immediately.
- [ ] **Popup auto-hides**: Popup auto-hides after 10 seconds of inactivity.
- [ ] **Password field suppressed**: Select text in a password field → NO popup appears (AXRole check).
- [ ] **Empty text**: Select empty/whitespace → only "Ask about this" shown.
- [ ] **Max 5 chips**: Even if more categories match, only 5 chips are shown.

---

## 8. In-Place Editing

- [ ] **Click chip → AI edits**: Select text in Notes, click "Fix grammar" → shimmer animation plays on chip → AI processes → text is replaced in-place.
- [ ] **AX write works**: In supported apps (Notes, Safari text areas), text is replaced via `AXUIElementSetAttributeValue` (tier 1).
- [ ] **Pasteboard fallback**: In apps where AX write fails, text is replaced via clipboard + Cmd+V simulation (tier 2), then clipboard restored.
- [ ] **Keystroke fallback** (tier 3): In Terminal or other resistant apps, text is typed character-by-character via CGEventPost.
- [ ] **Edit toast appears**: After successful edit, a small green toast appears at top-left of screen for 2 seconds: "✓ Fixed N words".
- [ ] **Toast auto-fades**: Toast fades out after 2 seconds with a fade-out animation.
- [ ] **Shimmer animation**: The clicked chip shows a shimmer gradient while the AI is processing.
- [ ] **Done flash**: After edit completes, chip shows a brief green flash before the popup closes.

---

## 9. Windows & Layout

- [ ] **Three separate windows**: Main panel (440×600), bot (44×44), suggestion popup (420×auto) — all independently positionable.
- [ ] **All windows always-on-top**: All three windows stay above other applications.
- [ ] **Window transparency**: All windows have transparent backgrounds with backdrop blur.
- [ ] **Suggestion popup positioning**: Popup clamped to screen bounds (x ≥ 12, y ≥ 12, not exceeding screen edge).
- [ ] **Toast window positioning**: Toast appears at top-left (24, 24) and auto-hides.
- [ ] **Bot window**: Non-resizable, 44×44, transparent, always-on-top.

---

## 10. Edge Cases

- [ ] **No internet**: Disconnect WiFi → chat returns API_ERROR → error card shown with recovery hint.
- [ ] **No API key**: Select HTTP provider without setting key → chat returns CREDENTIAL_NOT_SET error with suggestion to set key.
- [ ] **Invalid API key**: Set a bogus key → provider ping returns false, chat returns API_ERROR.
- [ ] **Rapid clicking**: Click suggestion chips rapidly → only the first processes (shimmer state disables button).
- [ ] **Very long selection**: Select 5000+ chars → classifier still runs, chips shown (Summarize prioritized).
- [ ] **Empty composer**: Press Enter with empty composer → no action.
- [ ] **Special characters**: Text with `"`, `$`, `` ` ``, `\` — proper escaping in pasteboard/keystroke fallback.
- [ ] **Multiple monitors**: Drag panel across displays → position clamped to the current monitor.
- [ ] **Fullscreen app**: Suggestion popup positions correctly relative to the visible screen area.

---

## Quick Command Reference

```bash
# Launch in dev mode
npm run panel:dev

# Run Rust tests
cd src-tauri && cargo test

# TypeScript check
npx tsc --noEmit

# Production build
npx tauri build

# Reset permissions (re-test setup wizard)
tccutil reset Accessibility com.pointer.panel
tccutil reset ListenEvent com.pointer.panel

# View credential files (confirm 0600 perms)
ls -la ~/.pointer/credentials/

# View sessions
ls ~/.pointer/sessions/

# Kill all pointer processes
pkill -f pointer-panel
```
