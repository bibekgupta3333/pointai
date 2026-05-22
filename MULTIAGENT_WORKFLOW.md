# Pointer Agent — Multi-Agent Workflow

Collaborative workflow for fixing and completing the Pointer Agent project using specialist agent roles with phase-gated verification.

## Team Roles

| Role | Responsibility |
|------|---------------|
| **Integration Manager** | Orchestrates all agents, resolves conflicts, merges outputs, owns final decision |
| **Desktop/System Engineer** | Context capture (cursor, selected text, active app), Accessibility API, osascript |
| **Rust Backend Engineer** | Tauri window management, file watching, commands (check_mtime, read_file, get_home_dir) |
| **Frontend Developer** | HTML/CSS/JS panel, polling logic, auto-reload, glass effect styling |
| **AI Integration Engineer** | Provider communication (opencode/Codex), stdin/stdout piping, prompt building |
| **Hotkey/Automation Engineer** | skhd configuration, Automator Service setup, keybinding testing |
| **QA/Testing Engineer** | End-to-end testing, hotkey verification, edge cases (no clipboard, missing app, etc.) |
| **Security Engineer** | Safe file I/O, home directory expansion, command injection prevention |

## Current Status

**What's Working:**
- ✅ Tauri panel app (frameless, always-on-top, transparent)
- ✅ File-based IPC (drawer.html polling)
- ✅ Frontend auto-reload with fade-in animations
- ✅ Agent script spawns panel at cursor position
- ✅ HTML rendering pipeline

**What Needs Fixing:**
- ⚠️ Context capture (clipboard read is working, but not fully reliable)
- ⚠️ Hotkey integration (skhd config created, but not tested)
- ⚠️ End-to-end flow (full hotkey→context→panel→response not verified)
- ⚠️ Error handling (missing inputs, failed commands, timeouts)

---

## Phase Workflow

All work follows **phase lifecycle** with gated verification:

```
bash scripts/phase.sh start <N>     # Mark phase N in progress
  → agents work in parallel
  → Integration Manager merges outputs
bash scripts/phase.sh done <N>      # Verify gate N → advance if pass
bash scripts/phase.sh status        # Show progress
```

### Phase 0: Context Capture Fix (Current)

**Goal:** Make `Select text → Hotkey → Panel opens` work reliably

**Lead:** Desktop/System Engineer

**Tasks:**
- [ ] Verify `pbpaste` gets selected text (test with different apps)
- [ ] Test cursor position capture via osascript
- [ ] Test active app detection
- [ ] Add logging to captureContext() for debugging
- [ ] Handle edge cases: empty clipboard, no app focus, timeout

**Dependencies:** None — this is blocking everything

**Gate Checks:**
```bash
bash scripts/verify-panel.sh 0-context
# ✅ Test 1: Select text in Chrome, run script, verify it captured
# ✅ Test 2: Select text in VS Code, run script, verify it captured
# ✅ Test 3: Empty clipboard, run script, don't crash
```

---

### Phase 1: Hotkey Integration

**Goal:** Option+Shift+D automatically triggers the script

**Lead:** Hotkey/Automation Engineer

**Tasks:**
- [ ] Verify skhd is running (`skhd --status` or `ps aux | grep skhd`)
- [ ] Test hotkey manually: Option+Shift+D pressed → script runs
- [ ] Verify hotkey works in different apps (Chrome, VS Code, Safari, etc.)
- [ ] Create fallback: Automator Service as backup if skhd fails
- [ ] Document hotkey shortcuts (D=drawer, R=region, L=last)

**Dependencies:** Phase 0 complete

**Gate Checks:**
```bash
bash scripts/verify-panel.sh 1-hotkey
# ✅ Test 1: Option+Shift+D in Chrome → panel appears
# ✅ Test 2: Option+Shift+R in VS Code → drag to select region
# ✅ Test 3: Option+Shift+L → last conversation reopens
```

---

### Phase 2: AI Provider Integration

**Goal:** Selected text flows through to AI provider and returns response

**Lead:** AI Integration Engineer

**Tasks:**
- [ ] Verify opencode CLI is installed and working
- [ ] Test: `echo "explain this" | opencode run` returns response
- [ ] Add timeout handling (120s max wait)
- [ ] Add error handling for provider failures
- [ ] Test with Codex as fallback provider
- [ ] Log all provider I/O for debugging

**Dependencies:** Phase 0 complete

**Gate Checks:**
```bash
bash scripts/verify-panel.sh 2-provider
# ✅ Test 1: Query opencode, get response, write to drawer.html
# ✅ Test 2: Timeout after 120s if provider hangs
# ✅ Test 3: Provider error → show error message in panel, don't crash
```

---

### Phase 3: End-to-End Flow

**Goal:** Full: Select → Hotkey → AI Response in Panel

**Lead:** Integration Manager

**Tasks:**
- [ ] Desktop Engineer: Context capture working
- [ ] Hotkey Engineer: Hotkey fires reliably
- [ ] AI Engineer: Provider returns response
- [ ] QA Engineer: Test 10 scenarios, all pass
- [ ] Security Engineer: Audit file I/O, home dir expansion, input sanitization

**Dependencies:** Phases 0, 1, 2 complete

**Gate Checks:**
```bash
bash scripts/verify-panel.sh 3-e2e
# ✅ Test 1: Select code in VS Code → Option+Shift+D → panel shows explanation
# ✅ Test 2: Select error message in Chrome → panel shows fix suggestion
# ✅ Test 3: Select text in any app → works reliably
# ✅ Test 4: Panel displays response with proper formatting
# ✅ Test 5: Multiple queries in sequence work (follow-ups)
```

---

## Communication Protocol

### Broadcast (Before Acting)
```
[BROADCAST][RoleName]
Finding: <what was discovered>
Risk: <potential issues>
Suggested Action: <what should be done>
Dependencies: <what's needed first>
```

**Example:**
```
[BROADCAST][Desktop/System Engineer]
Finding: pbpaste returns empty string when no text selected in Safari
Risk: Script will send empty query to AI provider, wasting time
Suggested Action: Fall back to clipboard buffer if pbpaste empty, or ask user to select text first
Dependencies: Need to test pbpaste behavior across all macOS apps
```

### Negotiation (When Agents Disagree)
```
[NEGOTIATION]
Topic: <the disagreement>
Option A: <proposal from Agent X>
Option B: <proposal from Agent Y>
Agent Opinions: 
  - Agent X: pros/cons
  - Agent Y: pros/cons
Tradeoffs: <what's gained/lost with each>
Decision: <Integration Manager decides>
Reason: <why that decision>
```

### Decision (Major Implementation Choices)
```
[DECISION]
Problem: <the problem being solved>
Chosen Solution: <what was chosen>
Rejected Alternatives: <what was NOT chosen and why>
Reason: <decision rationale>
Impact: <what changes because of this>
Rollback Plan: <how to undo if it fails>
```

---

## Parallel Work (During Phases)

### Phase 0 (Context Capture)
- Desktop Engineer: Tests context capture in parallel
- Security Engineer: Audits file I/O while testing
- QA Engineer: Writes test scripts for edge cases

### Phase 1 (Hotkey Integration)
- Hotkey Engineer: Tests skhd configuration
- Frontend Developer: Adds spinner/loading state to panel (independent)
- Rust Engineer: Optimizes window positioning code (independent)

### Phase 2 (AI Provider Integration)
- AI Engineer: Integrates opencode/Codex
- Frontend Developer: Adds response formatting (markdown, code blocks)
- QA Engineer: Tests provider timeouts and failures

### Phase 3 (End-to-End)
- QA Engineer: Runs full test suite (10+ scenarios)
- Security Engineer: Penetration testing (malicious inputs, path traversal)
- Integration Manager: Synthesizes results, decides go/no-go

---

## Key Files & Scripts

| File | Purpose |
|------|---------|
| `src/agent/pointer-drawer.js` | Main orchestrator — calls captureContext, spawns panel, pipes to AI |
| `src/agent/pointer-buffer.js` | Conversation history persistence |
| `src/index.html` | Tauri panel UI — polls drawer.html, renders responses |
| `src-tauri/src/lib.rs` | Rust backend — window, file commands, position args |
| `~/.config/skhd/skhdrc` | Hotkey config — Option+Shift+D/R/L bindings |
| `scripts/verify-panel.sh` | Gate verification — tests each phase |
| `.phase` | Phase state (e.g., `phase=0; status=in-progress`) |

---

## Testing Checklist

### Phase 0: Context Capture
- [ ] Select text in Chrome, run script, see it logged
- [ ] Select text in VS Code, run script, see it logged
- [ ] Select text in Safari, run script, see it logged
- [ ] Select text in Terminal, run script, see it logged
- [ ] No text selected, pbpaste empty, script doesn't crash
- [ ] Cursor position captured accurately
- [ ] Active app name detected correctly

### Phase 1: Hotkey Integration
- [ ] Option+Shift+D works in Chrome
- [ ] Option+Shift+D works in VS Code
- [ ] Option+Shift+D works in Safari
- [ ] Option+Shift+R opens region select overlay
- [ ] Option+Shift+L reopens last conversation
- [ ] Hotkey works even if pointer-panel is already running
- [ ] Hotkey works from any app/window

### Phase 2: AI Provider Integration
- [ ] opencode installed and `opencode run` works
- [ ] Query sent to opencode via stdin
- [ ] Response received and written to drawer.html
- [ ] Panel auto-reloads and displays response
- [ ] Timeout after 120s if provider hangs
- [ ] Error message shown if provider fails
- [ ] Works with both opencode and Codex

### Phase 3: End-to-End
- [ ] Select code → Option+Shift+D → panel shows explanation ✅
- [ ] Select error → Option+Shift+D → panel shows fix ✅
- [ ] Select text → Option+Shift+D → panel shows response ✅
- [ ] Follow-up questions in panel work
- [ ] Panel closes with ⌘W
- [ ] Multiple queries in sequence work
- [ ] Works reliably 10+ times in a row

---

## Decision Log

### Decision 1: File-Based IPC vs Tauri IPC
```
[DECISION]
Problem: How should panel and agent script communicate?
Chosen Solution: File-based (drawer.html + input.json polling)
Rejected Alternatives: 
  - Tauri IPC (requires boilerplate, harder to debug)
  - Socket communication (overkill for this use case)
  - Shared memory (unsafe, macOS-specific)
Reason: Simple, human-debuggable, survives app restarts
Impact: All communication goes through ~/.pointer/drawer/
Rollback Plan: Switch to Tauri IPC if file watching becomes unreliable
```

### Decision 2: Context Capture Method
```
[DECISION]
Problem: How to reliably get selected text on macOS?
Chosen Solution: Read from clipboard (pbpaste)
Rejected Alternatives:
  - Accessibility API direct (fragile, app-dependent)
  - Service menu (requires user action)
  - OS clipboard (same as pbpaste, but less reliable)
Reason: Works across all macOS apps, simple, no Accessibility permissions needed
Impact: User must copy/select text (it goes to clipboard)
Rollback Plan: Fall back to Accessibility API if pbpaste unreliable
```

---

## Integration Manager: Final Checklist

Before marking each phase complete:

### Phase 0 Completion Checklist
- [ ] Desktop Engineer: captureContext() tested in 4+ apps
- [ ] Security Engineer: No path traversal, home dir expansion safe
- [ ] QA Engineer: Edge case tests pass (empty, timeout, wrong app)
- [ ] Integration Manager: Approves captureContext() as "reliable"

### Phase 1 Completion Checklist
- [ ] Hotkey Engineer: skhd running, hotkeys fire in 4+ apps
- [ ] Desktop Engineer: No conflicts with system hotkeys
- [ ] QA Engineer: Hotkey tests pass 10+ times
- [ ] Integration Manager: Approves hotkey setup as "production ready"

### Phase 2 Completion Checklist
- [ ] AI Engineer: Provider integration tested (opencode + Codex)
- [ ] Frontend Engineer: Response formatting works (code, markdown)
- [ ] QA Engineer: Timeout/error handling verified
- [ ] Integration Manager: Approves provider as "ready for users"

### Phase 3 Completion Checklist
- [ ] QA Engineer: Full e2e test suite passes (10+ scenarios)
- [ ] Security Engineer: Penetration testing results clean
- [ ] All Agents: Sign off on their components
- [ ] Integration Manager: **Final approval — ready to ship**

---

## How to Run This Workflow

```bash
# Phase 0: Fix context capture
bash scripts/phase.sh start 0
# → Desktop Engineer works
# → QA Engineer writes tests
# → Once all agents done:
bash scripts/phase.sh done 0
# → Auto-runs verify-panel.sh 0-context
# → If PASS: phase advances, status updates
# → If FAIL: stays in phase 0, agents fix issues

# Phase 1: Hotkey integration
bash scripts/phase.sh start 1
# → Hotkey Engineer, QA Engineer work in parallel
bash scripts/phase.sh done 1
# → verify-panel.sh 1-hotkey runs
# → If PASS: advances to phase 2

# ... and so on through phase 3
```

**Current Status:** Phase 0 in progress (context capture fixes)
