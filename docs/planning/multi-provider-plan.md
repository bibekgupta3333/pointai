# Pointer v1.0 — System-Level AI Companion Plan

## Vision

Pointer is an Apple-quality, system-level AI companion for macOS. A floating
bot icon lives on screen. Click it to chat. Select text in any app and Pointer
appears nearby with context-aware suggestions like "Fix grammar" or "Write
email."  Choosing an action edits the text **in-place** inside the target app —
no copy/paste, no switching windows.  Think Cursor's AI panel, but for
**every** macOS application.

User experience principles:
- **Ambient, not in-your-face** — appears only when useful, hides otherwise
- **Direct manipulation** — edits happen where the user is, not in a separate window
- **Sub-300ms response** — suggestion menu feels instant
- **Works everywhere** — Safari, Notes, Terminal, VS Code, Slack, Mail, etc.
- **Looks native** — SF Symbols, glass blur, matching Apple HIG

---

## 1. UX Flow

### 1.1 Floating Bot (Persistent)

```
┌──────┐
│  ✦   │  ← 36×36 pt icon, always-on-top, draggable
└──────┘       glass pill, accent glow on hover

Click → opens pointer panel at bot position
Right-click → quick actions (Settings, Quit, Hide)
```

### 1.2 Text Selection → Suggestion Popup

```
┌──────────────────────────────────────────────┐
│  Safari — Notes                              │
│                                              │
│  The quick brown fox jumps over the laz│y dog.│   ← user selects text
│                                ┌─────────────┼─────────────┐
│                                │ ✦ Fix grammar              │
│                                │ 📧 Write email              │
│                                │ 🔍 Search web               │
│                                │ 📝 Summarize                │
│                                │ 💬 Ask about this           │
│                                └─────────────────────────────┘
│                                    ↑ suggestion popup
│                                    anchored to selection bounds
```

**Behavior:**
- Appears 300ms after mouse-up on a text selection (debounced)
- Anchored near the selection: above if space, below otherwise, horizontally centered
- 5 suggestion chips maximum, scrollable on hover if overflow
- Clicking a chip triggers the action
- Clicking "Ask about this" opens the full bot panel
- Disappears on next mouse click elsewhere or `Esc`
- Never steals keyboard focus — the popup is a non-activating panel
- Selection in password fields or Terminal password prompts → suppressed

### 1.3 In-Place Editing Flow

```
1. User selects "The quikc brown fox"
2. Suggestion popup appears → clicks "Fix grammar"
3. Selected text gets a subtle shimmer animation (200ms)
4. AI processes: "The quick brown fox"
5. Corrected text replaces selection in-place with a brief pulse highlight
6. A micro-toast appears near the edit for 2s: "✓ Fixed grammar"
```

**Technical mechanism:**
- Via `AXUIElementSetAttributeValue` with `kAXSelectedTextAttribute` (primary)
- Fallback: `NSPasteboard` write + `CGEventPost` `Cmd+V` (if AX write fails)
- Fallback: `CGEventPost` keystroke simulation (for Terminal, password fields)

### 1.4 Agent Mode (Chat Panel)

```
┌──────────────────────────────────────────────┐
│  ● ● ●   Pointer         [ChatGPT gpt-4o ▾] │
│──────────────────────────────────────────────│
│                                              │
│  ┌ Safari — Notes ──────────────────────┐   │
│  │ The quick brown fox jumps...          │   │
│  └──────────────────────────────────────┘   │
│                                              │
│  You: Fix the grammar in the selected text   │
│                                              │
│  Pointer: I'll fix that in-place.            │
│  ✓ Edited text in Notes (3 words changed)    │
│                                              │
│  The quick brown fox jumps over the lazy dog.│
│                                              │
│  ┌─── Suggested Actions ─────────────────┐   │
│  │ 📝 Explain changes │ 🌐 Translate     │   │
│  │ 🔊 Read aloud     │ 📋 Copy           │   │
│  └───────────────────────────────────────┘   │
│                                              │
│  ┌──────────────────────────────────────┐    │
│  │ Ask anything...                [✦]   │    │
│  └──────────────────────────────────────┘    │
└──────────────────────────────────────────────┘
```

---

## 2. System Architecture

```
┌──────────────────────────────────────────────────────────────────┐
│                     macOS Integration Layer                        │
│                                                                   │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │ CGEventTap   │  │ AXObserver   │  │ NSPasteboard           │ │
│  │ - mouse up   │  │ - selection  │  │ - read/write clipboard │ │
│  │ - key events │  │   changes    │  │ - change count polling │ │
│  │ - hotkeys    │  │ - focus chg  │  │ - multi-type support   │ │
│  └──────┬───────┘  └──────┬───────┘  └───────────┬────────────┘ │
│         │                 │                       │              │
│  ┌──────┴─────────────────┴───────────────────────┴────────────┐ │
│  │              Event Bus (mpsc::channel)                        │ │
│  │  SelectionChanged | FocusChanged | MouseUp | Hotkey | Clip   │ │
│  └──────────────────────────┬───────────────────────────────────┘ │
└─────────────────────────────┼────────────────────────────────────┘
                              │
┌─────────────────────────────┼────────────────────────────────────┐
│                     Pointer Engine (Rust)                          │
│                             │                                     │
│  ┌──────────────────────────┴──────────────────────────────┐    │
│  │                   Event Router                            │    │
│  │  Routes events to: suggestion engine | agent | window mgr │    │
│  └──────────┬───────────────────────────┬───────────────────┘    │
│             │                           │                         │
│  ┌──────────┴──────────┐  ┌─────────────┴──────────────────┐    │
│  │  Suggestion Engine   │  │       Agent Runtime             │    │
│  │                      │  │                                 │    │
│  │  - Text classifier   │  │  - Tool registry                │    │
│  │  - Action resolver   │  │  - Tool execution engine        │    │
│  │  - Popup manager     │  │  - Multi-turn loop              │    │
│  │  - Debounce/cooldown │  │  - Safety sandbox               │    │
│  └──────────┬───────────┘  └─────────────┬──────────────────┘    │
│             │                            │                        │
│  ┌──────────┴────────────────────────────┴──────────────────┐    │
│  │                  Provider Layer                            │    │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────────┐ │    │
│  │  │ ChatGPT  │ │ Claude   │ │ Gemini   │ │ OpenCode/CLI │ │    │
│  │  │ (agent)  │ │ (agent)  │ │ (stream) │ │ (stdout)     │ │    │
│  │  └──────────┘ └──────────┘ └──────────┘ └──────────────┘ │    │
│  │         ▲              ▲            ▲            ▲         │    │
│  │         └──────────────┴────────────┴────────────┘         │    │
│  │              ProviderRegistry (trait dispatch)              │    │
│  └────────────────────────────────────────────────────────────┘    │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │                   In-App Editor                            │    │
│  │                                                            │    │
│  │  ┌─────────────────┐  ┌──────────────┐  ┌──────────────┐ │    │
│  │  │ AXTextWriter    │  │ PasteWriter  │  │ KeystrokeSim │ │    │
│  │  │ (primary)       │  │ (fallback 1) │  │ (fallback 2) │ │    │
│  │  │ AXSetAttribute  │  │ NSPasteboard │  │ CGEventPost  │ │    │
│  │  │ SelectedText    │  │  + Cmd+V     │  │  key events  │ │    │
│  │  └─────────────────┘  └──────────────┘  └──────────────┘ │    │
│  └──────────────────────────────────────────────────────────┘    │
└──────────────────────────────────────────────────────────────────┘
```

---

## 3. Accessibility Layer (Reading & Writing Any App)

### 3.1 Why we don't need new crates

Tauri transitively depends on `objc2-app-kit` v0.3.2 and `objc2-foundation`
v0.3.2.  The Accessibility framework is part of AppKit.  We can call any
`AXUIElement*` C function through `objc2` runtime message passing or by
linking `ApplicationServices.framework` directly.

**No new crates needed.**  Pure `objc2` + existing `core-foundation`.

### 3.2 Reading text from any app

```rust
// src-tauri/src/accessibility/reader.rs

use objc2_foundation::NSString;
use objc2::msg_send;

/// Get selected text from the focused element of any application.
pub fn get_selected_text(pid: i32) -> Option<String> {
    unsafe {
        // AXUIElementCreateApplication(pid)
        let app_ref: id = msg_send![class!(AXUIElement),
            elementWithApplicationProcessIdentifier: pid];

        // AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute, &focused)
        let focused: id = msg_send![app_ref, focusedUIElement];

        // AXUIElementCopyAttributeValue(focused, kAXSelectedTextAttribute, &text)
        let text: id = msg_send![focused, selectedText];
        if text.is_null() { return None; }

        Some(NSString::from_id(text).unwrap().to_string())
    }
}

/// Get the bounds of selected text in screen coordinates (for popup positioning).
pub fn get_selection_bounds(pid: i32) -> Option<(f64, f64, f64, f64)> {
    // kAXSelectedTextRangeAttribute → range bounds
    // AXUIElementCopyParameterizedAttributeValue(element, kAXBoundsForRangeParameterizedAttribute, range, &bounds)
    // Returns (x, y, width, height)
}

/// Get text surrounding the selection (±200 chars) for context.
pub fn get_selection_context(pid: i32, radius: usize) -> Option<String> {
    // kAXVisibleCharacterRangeAttribute → visible range
    // AXUIElementCopyParameterizedAttributeValue(element, kAXStringForRangeParameterizedAttribute, range, &text)
}
```

### 3.3 Writing text back to any app

```rust
// src-tauri/src/accessibility/writer.rs

/// Primary method: AXSetAttributeValue on SelectedText
pub fn replace_selected_text(pid: i32, new_text: &str) -> Result<(), AppError> {
    unsafe {
        let app_ref = get_app_element(pid);
        let focused = get_focused_element(app_ref)?;

        // Try AX set
        let ns_str = NSString::from_str(new_text);
        let result: AXError = msg_send![focused,
            setAttributeValue: ns_str forAttribute: kAXSelectedTextAttribute];

        if result == AXError::Success {
            return Ok(());
        }
        // Fall through to paste method
    }
    fallback_paste(new_text)
}

/// Fallback 1: Write to pasteboard + simulate Cmd+V
fn fallback_paste(text: &str) -> Result<(), AppError> {
    // 1. Save current clipboard content
    // 2. NSPasteboard.generalPasteboard().clearContents()
    // 3. NSPasteboard.generalPasteboard().setString(text)
    // 4. CGEventPost(Cmd+V)
    // 5. Restore original clipboard after 500ms
}

/// Fallback 2: Simulate keystrokes character by character
fn fallback_keystrokes(text: &str) -> Result<(), AppError> {
    // For each char: CGEventCreateKeyboardEvent + CGEventPost
    // Used when both AX and paste fail (Terminal, password fields)
}
```

### 3.4 Event Monitoring

```rust
// src-tauri/src/accessibility/events.rs

use core_graphics::event::{CGEvent, CGEventTap, ...};

/// Mouse-up event tap: detect potential text selection
pub fn start_mouse_monitor(tx: mpsc::Sender<AccessibilityEvent>) {
    std::thread::spawn(move || {
        let tap = CGEventTap::new(
            CGEventTapLocation::HID,
            CGEventTapPlacement::TailAppendEvent,
            CGEventTapOptions::ListenOnly,
            &[CGEventType::LeftMouseUp, CGEventType::OtherMouseUp],
            move |_proxy, _event_type, event| {
                tx.send(AccessibilityEvent::MouseUp).ok();
                Some(event) // pass through
            },
        ).unwrap();

        let run_loop_source = tap.mach_port();
        let run_loop = CFRunLoop::current();
        run_loop.add_source(run_loop_source, kCFRunLoopDefaultMode);
        tap.enable();
        CFRunLoop::run();
    });
}

/// AXObserver: detect selection changes in frontmost app
pub fn start_selection_observer(tx: mpsc::Sender<AccessibilityEvent>) { ... }
```

### 3.5 Permission Handling

| Permission | Required For | How to Request |
|-----------|-------------|---------------|
| **Accessibility** | Reading/writing text in other apps, AXObserver | System Preferences → Privacy → Accessibility |
| **Screen Recording** | Region capture (screencapture -i) | System Preferences → Privacy → Screen Recording |
| **Input Monitoring** | CGEventTap (mouse/keyboard monitoring) | System Preferences → Privacy → Input Monitoring |

On first launch, Pointer shows a permission setup wizard:
```
┌──────────────────────────────────────────┐
│  Welcome to Pointer                      │
│                                          │
│  To work across all apps, Pointer needs  │
│  two permissions:                        │
│                                          │
│  ✓ Accessibility   [Grant]  ← opens pref│
│  ○ Screen Recording [Grant]  ← only for │
│  ○ Input Monitoring [Grant]  ← region   │
│                                          │
│  [Skip]  [Continue with limited mode]    │
└──────────────────────────────────────────┘
```

---

## 4. Agent Mode Architecture

### 4.1 What "Agent Mode" Means

The AI provider receives **tool definitions** and can call them during a
conversation.  Pointer executes the tool locally and returns results.  The AI
can chain multiple tool calls to accomplish a multi-step task.

### 4.2 Tool Registry

```rust
// src-tauri/src/agent/tools.rs

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolDefinition {
    pub name: String,           // "edit_selected_text"
    pub description: String,    // "Replace the currently selected text in the active app"
    pub parameters: Value,      // JSON Schema for parameters
    pub requires_accessibility: bool,
    pub risk_level: RiskLevel,  // Safe | Destructive | Network | System
}

#[derive(Debug, Clone)]
pub enum RiskLevel { Safe, Destructive, Network, System }

// Core tools
pub fn default_tools() -> Vec<ToolDefinition> {
    vec![
        ToolDefinition {
            name: "edit_selected_text".into(),
            description: "Replace the selected text in the frontmost application with new text. Use this to correct grammar, rewrite sentences, or apply formatting changes.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "new_text": { "type": "string", "description": "The replacement text" }
                },
                "required": ["new_text"]
            }),
            requires_accessibility: true,
            risk_level: RiskLevel::Destructive,
        },
        ToolDefinition {
            name: "insert_text_at_cursor".into(),
            description: "Insert text at the current cursor position in the active app.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "text": { "type": "string" }
                },
                "required": ["text"]
            }),
            requires_accessibility: true,
            risk_level: RiskLevel::Safe,
        },
        ToolDefinition {
            name: "read_file".into(),
            description: "Read the contents of a file on disk.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "path": { "type": "string" }
                },
                "required": ["path"]
            }),
            requires_accessibility: false,
            risk_level: RiskLevel::Safe,
        },
        ToolDefinition {
            name: "run_terminal_command".into(),
            description: "Run a shell command and return its output.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "command": { "type": "string" },
                    "cwd": { "type": "string" }
                },
                "required": ["command"]
            }),
            requires_accessibility: false,
            risk_level: RiskLevel::System,
        },
        ToolDefinition {
            name: "search_web".into(),
            description: "Search the web and return results.".into(),
            parameters: json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string" }
                },
                "required": ["query"]
            }),
            requires_accessibility: false,
            risk_level: RiskLevel::Network,
        },
        // ... more tools as needed
    ]
}
```

### 4.3 Tool Execution Engine

```rust
// src-tauri/src/agent/executor.rs

pub struct ToolExecutor {
    accessibility: AccessibilityContext,
}

impl ToolExecutor {
    pub fn execute(&self, tool_name: &str, params: Value) -> Result<ToolResult, AppError> {
        match tool_name {
            "edit_selected_text" => {
                let new_text = params["new_text"].as_str().ok_or(...)?;
                let pid = self.accessibility.frontmost_pid()?;
                replace_selected_text(pid, new_text)
                    .map(|_| ToolResult { success: true, output: "Text replaced".into() })
            }
            "read_file" => {
                let path = params["path"].as_str().ok_or(...)?;
                // Validate path is safe
                let content = std::fs::read_to_string(path)?;
                Ok(ToolResult { success: true, output: content })
            }
            "run_terminal_command" => {
                // Require user confirmation for destructive/system commands
                // Run in sandboxed environment
                // Timeout: 30s
            }
            // ...
        }
    }
}
```

### 4.4 Agent Loop (Multi-Turn)

```rust
// src-tauri/src/agent/loop.rs

pub fn run_agent_loop(
    provider: &dyn AgentProvider,
    session: &Session,
    max_turns: usize,  // default: 10
) -> Result<String, AppError> {
    let mut messages = session.messages.clone();
    let executor = ToolExecutor::new();

    for turn in 0..max_turns {
        // 1. Build request with tool definitions
        let request = provider.build_agent_request(&messages, &executor.tools());

        // 2. Send to provider, get response (may contain tool_calls)
        let response = provider.send_agent_message(request)?;

        // 3. If response has tool calls, execute them
        if let Some(tool_calls) = response.tool_calls {
            let mut results = Vec::new();
            for call in tool_calls {
                let result = executor.execute(&call.name, call.params)?;
                results.push(ToolResultMessage { call_id: call.id, result });
            }
            // Append tool results to conversation
            messages.push(assistant_message_with_tool_calls(response));
            messages.extend(tool_result_messages(results));
            continue; // next turn
        }

        // 4. No tool calls → final response
        return Ok(response.content);
    }

    Err(AppError::new("MAX_AGENT_TURNS")
        .message("Agent exceeded maximum turns without completing"))
}
```

### 4.5 Provider Abstraction for Agent Mode

```rust
// src-tauri/src/provider/mod.rs (extended)

pub trait Provider: Send + Sync {
    // ── identity ──
    fn id(&self) -> &str;
    fn label(&self) -> &str;
    fn provider_kind(&self) -> ProviderKind;
    fn available_models(&self) -> &[ModelInfo];

    // ── standard chat ──
    fn build_chat_request(&self, messages: &[Message], model: &str, creds: &Credentials) -> ProviderRequest;

    // ── agent mode ──
    fn supports_agent_mode(&self) -> bool { false }
    fn build_agent_request(&self, messages: &[Message], tools: &[ToolDefinition], model: &str, creds: &Credentials) -> ProviderRequest {
        // default: same as chat (no tools)
        self.build_chat_request(messages, model, creds)
    }
}

pub enum ProviderKind {
    Cli,                     // opencode, codex (local binary)
    HttpApi(HttpApiConfig),  // ChatGPT, Claude, Gemini
}

pub struct HttpApiConfig {
    pub endpoint: String,
    pub auth_header_name: String,   // "Authorization" or "x-api-key"
    pub auth_value_prefix: String,  // "Bearer " or ""
    pub streaming_supported: bool,
    pub agent_supported: bool,
}

pub struct ModelInfo {
    pub id: String,           // "gpt-4o"
    pub label: String,        // "GPT-4o"
    pub context_window: usize, // 128000
    pub supports_agent: bool,
}

pub struct ProviderInfo {
    pub id: String,
    pub label: String,
    pub kind: ProviderKind,
    pub available: bool,
    pub credential_status: CredentialStatus,
    pub models: Vec<ModelInfo>,
    pub supports_agent: bool,
}

pub enum CredentialStatus {
    Set,        // API key found (file or env)
    EnvVar,     // Found via environment variable
    None,       // No key configured
}
```

### 4.6 Provider Implementations

| Provider | Agent Support | Streaming | Notes |
|----------|:---:|:---:|-------|
| **ChatGPT (OpenAI)** | Yes | SSE | `tools` param, `tool_choice: "auto"` |
| **Claude (Anthropic)** | Yes | SSE | `tools` param, native tool_use blocks |
| **Gemini (Google)** | Partial | SSE | `tools` + `functionCall` config |
| **OpenCode (CLI)** | No | stdout | CLI process, no tool API |
| **Codex (CLI)** | No | stdout | CLI process, no tool API |

---

## 5. Suggestion Engine

### 5.1 Trigger Flow

```
MouseUp detected (CGEventTap)
  │
  ├─ Debounce: 300ms (cancel if mouse moves or new MouseDown)
  │
  ├─ Check: is frontmost app in blocklist? (password managers, system prefs)
  │    └─ Yes → suppress
  │
  ├─ Read: AXUIElementCopyAttributeValue(focused, kAXSelectedTextAttribute)
  │    └─ Empty or < 3 chars → suppress
  │
  ├─ Classify: What action categories match this text?
  │    └─ See §5.2
  │
  ├─ Read: Selection bounds for popup positioning (§5.3)
  │
  └─ Show: Tauri overlay window at selection position
```

### 5.2 Text Classifier

**Option A: Rule-based (P0 — ships immediately)**
```rust
pub fn classify(text: &str) -> Vec<SuggestionCategory> {
    let mut suggestions = Vec::new();

    if has_spelling_errors(text) || has_grammar_issues(text) {
        suggestions.push(SuggestionCategory::FixGrammar);
    }
    if text.len() < 280 && !text.contains('\n') {
        suggestions.push(SuggestionCategory::ContinueWriting);
    }
    if text.contains('@') || looks_like_draft(text) {
        suggestions.push(SuggestionCategory::WriteEmail);
    }
    if text.len() > 100 && !text.contains('\n') {
        suggestions.push(SuggestionCategory::Summarize);
    }
    if text.len() < 50 {
        suggestions.push(SuggestionCategory::SearchWeb);
    }
    if contains_code(text) {
        suggestions.push(SuggestionCategory::ExplainCode);
        suggestions.push(SuggestionCategory::FixCode);
    }

    suggestions.truncate(5);
    suggestions
}
```

**Option B: LLM Classifier (P1 — enhances after P0)**
Send the text + brief description to a fast model (GPT-3.5-turbo or Claude Haiku)
asking "What are the 3 most useful actions for this text?"  Cache results for
identical text.  This gives higher-quality suggestions but adds 500-800ms latency.

### 5.3 Popup Positioning Logic

```
Given: selection_bounds = (sx, sy, sw, sh) in screen coordinates

Option 1 (preferred): Above the selection
  popup_x = sx + sw/2 - popup_w/2  (centered)
  popup_y = sy - popup_h - 8       (8px gap above)

Option 2: Below the selection (if above would be off-screen)
  popup_y = sy + sh + 8

Clamp to screen edges:
  popup_x = clamp(popup_x, 12, screen_w - popup_w - 12)
  popup_y = clamp(popup_y, 12, screen_h - popup_h - 12)
```

### 5.4 Suggestion Categories

```rust
pub enum SuggestionCategory {
    FixGrammar,        // "Fix grammar"
    FixSpelling,       // "Fix spelling"
    ImproveWriting,    // "Improve writing"
    WriteEmail,        // "Write email"
    ContinueWriting,   // "Continue writing"
    Summarize,         // "Summarize"
    Explain,           // "Explain this"
    Translate,         // "Translate"
    SearchWeb,         // "Search web"
    ExplainCode,       // "Explain code"
    FixCode,           // "Fix code"
    AskAbout,          // "Ask about this" (always present)
}
```

---

## 6. Frontend Design

### 6.1 Component Tree (Updated)

```
App
├── FloatingBot               ← NEW: always-on-top compact icon
│   ├── BotIcon (SF Symbol: sparkles, 36×36)
│   └── BotMenu (right-click → Settings, Quit)
│
├── MainPanel                   ← EXISTING: full chat panel
│   ├── Header
│   │   ├── TrafficLights
│   │   ├── ProviderSelector   ← NEW: replaces static badge
│   │   └── ResetButton
│   ├── EmptyState
│   ├── StructuredView
│   │   ├── ContextCard
│   │   ├── AgentTurnCard      ← NEW: shows tool calls/results
│   │   ├── StatusStrip
│   │   ├── MessageList
│   │   ├── SuggestedActions
│   │   ├── ErrorCard
│   │   ├── Composer
│   │   └── Footer
│   └── ProviderSettingsPanel  ← NEW: slide-over
│
└── SuggestionPopup             ← NEW: floating near selection
    ├── SuggestionChip × N
    └── MoreChevron (if >5 categories)
```

### 6.2 Floating Bot Design

```css
.floating-bot {
  width: 36px;
  height: 36px;
  border-radius: 18px;
  background: var(--surface);
  backdrop-filter: blur(40px);
  border: 0.5px solid var(--border);
  box-shadow: 0 4px 16px rgba(0,0,0,0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;  /* dragging via startDragging() */
  transition: transform 0.15s, box-shadow 0.15s;
}

.floating-bot:hover {
  transform: scale(1.08);
  box-shadow: 0 0 0 2px var(--accent-subtle), 0 4px 20px rgba(0,122,255,0.15);
}

.floating-bot:active {
  transform: scale(0.95);
}
```

**Positioning:** Saved in settings. Default: right edge, vertically centered.
On drag → saves position. On double-click → opens full panel.

### 6.3 Suggestion Popup Design

```css
.suggestion-popup {
  display: flex;
  gap: 6px;
  padding: 6px 8px;
  background: rgba(28, 28, 30, 0.92);
  backdrop-filter: blur(40px);
  border: 0.5px solid var(--border);
  border-radius: 16px;
  box-shadow: 0 0 0 0.5px rgba(255,255,255,0.05), 0 8px 32px rgba(0,0,0,0.4);
  opacity: 0;
  transform: translateY(4px);
  animation: popup-enter 0.18s ease-out forwards;
}

@keyframes popup-enter {
  to { opacity: 1; transform: translateY(0); }
}

.suggestion-chip {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 10px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text);
  background: rgba(255,255,255,0.06);
  border: 0.5px solid rgba(255,255,255,0.06);
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.12s, border-color 0.12s;
}
.suggestion-chip:hover {
  background: var(--accent-subtle);
  border-color: rgba(0,122,255,0.3);
}
```

### 6.4 In-Place Edit Micro-Toast

```
Appears near the edit location for 2 seconds:

┌──────────────────────┐
│ ✓ Fixed 3 words      │
└──────────────────────┘
  ↑ transparent glass, auto-fades
```

### 6.5 Agent Turn Visualization

When the AI uses tools during agent mode:

```
┌─ ChatGPT ──────────────────────────────┐
│ Thinking...                            │  ← streaming indicator
│                                        │
│ I'll fix the grammar in your selection.│
│                                        │
│ ┌ Tool: edit_selected_text ──────────┐ │
│ │ Replacing with corrected text...   │ │
│ └ ✓ Done ───────────────────────────┘ │
│                                        │
│ The text has been corrected to:        │
│ "The quick brown fox jumps..."         │
└────────────────────────────────────────┘
```

---

## 7. Testing Strategy

### 7.1 Unit Tests (Rust)

| Module | Test Focus | Count Est |
|--------|-----------|-----------|
| `accessibility/reader.rs` | AX calls return correct types, error paths (no permission, no selection) | 15 |
| `accessibility/writer.rs` | Text replacement succeeds, fallback chain works, clipboard restore | 10 |
| `accessibility/events.rs` | Event tap creation, observer registration, debounce logic | 8 |
| `agent/tools.rs` | Tool definitions serialize correctly, risk levels match | 5 |
| `agent/executor.rs` | Each tool executes with valid/invalid params, error handling | 12 |
| `agent/loop.rs` | Multi-turn with tool calls, max turns exceeded, cancel mid-loop | 6 |
| `provider/chatgpt.rs` | Request building with/without tools, SSE parsing, error codes | 8 |
| `provider/claude.rs` | Request building, SSE parsing, tool_use blocks | 8 |
| `provider/gemini.rs` | Request building, JSON stream parsing | 6 |
| `suggestion/classifier.rs` | Each category triggers correctly, edge cases (empty, very long, code) | 10 |

**Total estimated new tests:** ~88  
**Existing tests:** 70  
**Combined:** ~158

### 7.2 Integration Tests

| Scenario | Steps | Validation |
|----------|-------|-----------|
| Full suggestion flow | 1. Simulate text selection 2. Verify suggestion categories 3. Click "Fix grammar" 4. Verify text replaced | Correct categories, correct replacement text |
| Agent multi-turn | 1. Send message 2. AI calls tool 3. Tool executes 4. AI responds | All turns recorded, final response correct |
| Permission denied | 1. Revoke accessibility 2. Trigger selection → shows permission prompt | Correct error state |
| Provider switch mid-session | 1. Ask ChatGPT 2. Switch to Claude 3. New chat starts with Claude | Clean state transition |
| Cancel during agent | 1. Start agent 2. Cancel mid-stream 3. Can send new message | Cancel flag works, state resets |

### 7.3 Accessibility Testing

Since we can't test AX APIs in CI (no GUI), we use:

1. **Mock AX layer:** Trait-based abstraction `trait AccessibilityProvider` with
   a mock implementation for tests and a real implementation for production.

2. **Manual test checklist:**
   - [ ] Safari: select URL text → "Open URL" suggestion
   - [ ] Notes: select text → "Fix grammar" suggestion → edit in-place
   - [ ] Terminal: select command output → "Explain" suggestion
   - [ ] VS Code: select code → "Explain code" / "Fix code" suggestions
   - [ ] Password field: select text → NO popup (suppressed)
   - [ ] Fullscreen app → popup positions correctly
   - [ ] Multiple displays → popup on correct display

3. **Dogfood script** (`scripts/dogfood-suggestions.sh`):
   ```bash
   # Opens common apps, selects text, verifies interaction
   ```

### 7.4 Performance Benchmarks

| Metric | Target | Measurement |
|--------|--------|-------------|
| Selection → popup visible | < 350ms | Timestamp delta |
| Click chip → edit complete | < 500ms (grammar fix) | Timestamp delta |
| Agent single tool turn | < 3s | Provider latency + tool execution |
| Popup dismiss on Esc | < 50ms | Frame count |
| Memory usage (idle) | < 120MB | `ps aux` RSS |
| Event tap CPU overhead | < 0.5% | `top` during typing |

---

## 8. Libraries & Dependencies

### 8.1 New Rust Crates to Add

| Crate | Purpose | Why needed |
|-------|---------|-----------|
| `reqwest` v0.12 (blocking) | HTTP client for API providers | Currently no HTTP capability |
| *(none for macOS integration)* | Accessibility calls via existing `objc2` | Already in tree via Tauri |

### 8.2 Existing Transitive Crates We'll Use

| Crate | Version | Usage |
|-------|---------|-------|
| `objc2` | 0.6.4 | `msg_send!` for AXUIElement APIs |
| `objc2-app-kit` | 0.3.2 | NSPasteboard, NSWorkspace, NSRunningApplication |
| `objc2-foundation` | 0.3.2 | NSString, NSArray, NSDictionary |
| `core-foundation` | 0.10.1 | CFString, CFDictionary, CFRunLoop (for event tap) |
| `core-graphics` | 0.25.0 | CGEvent, CGEventTap, CGPoint, mouse position |

### 8.3 macOS Frameworks to Link

```
ApplicationServices.framework  ← AXUIElement APIs
Carbon.framework                ← CGEventTap run loop
```

Add to `build.rs` or `Cargo.toml`:
```toml
[target.'cfg(target_os = "macos")'.dependencies]
# All already available transitively — just need link directives

# In build.rs:
println!("cargo:rustc-link-lib=framework=ApplicationServices");
```

### 8.4 Frontend (no new deps)

All UI uses existing React + CSS.  No new npm packages needed for components.
The animation system uses CSS `@keyframes` (already in stylesheet).

---

## 9. Implementation Phases

### Phase 0 — Accessibility Foundation (Week 1)

| # | Task | Files | Tests |
|---|------|-------|-------|
| 0.1 | Create `accessibility/` module with `reader.rs`, `writer.rs`, `events.rs` | 3 new | 25 |
| 0.2 | Implement `get_selected_text(pid)` via `objc2` + AXUIElement | reader.rs | 5 |
| 0.3 | Implement `get_selection_bounds(pid)` for popup positioning | reader.rs | 3 |
| 0.4 | Implement `replace_selected_text(pid, text)` with 3-tier fallback | writer.rs | 8 |
| 0.5 | Implement `start_mouse_monitor()` with CGEventTap | events.rs | 5 |
| 0.6 | Implement `start_selection_observer()` with AXObserver | events.rs | 4 |
| 0.7 | Wire accessibility into Tauri setup (request permissions on launch) | lib.rs, main.rs | — |
| 0.8 | Create `AccessibilityProvider` trait for mock-testability | mod.rs | — |

**Gate:** `cargo test` passes all 25 new tests

### Phase 1 — Provider Abstraction Upgrade (Week 1–2)

| # | Task | Files |
|---|------|-------|
| 1.1 | Add `reqwest` (blocking) to Cargo.toml | Cargo.toml |
| 1.2 | Extend `Provider` trait: `provider_kind()`, `available_models()`, `supports_agent()` | mod.rs |
| 1.3 | Add `ProviderKind`, `ModelInfo`, `CredentialStatus` types | mod.rs |
| 1.4 | Refactor `ProviderInfo` (add kind, models, credential_status) | mod.rs |
| 1.5 | Add `CredentialsStore` module (file-based API keys, 0600) | credentials.rs |
| 1.6 | Build SSE parser module (OpenAI + Anthropic + Gemini formats) | sse.rs |
| 1.7 | Implement `chatgpt.rs` adapter (no agent yet) | chatgpt.rs |
| 1.8 | Implement `claude.rs` adapter (no agent yet) | claude.rs |
| 1.9 | Implement `gemini.rs` adapter | gemini.rs |
| 1.10 | Add new Tauri commands: credential + model management | commands.rs |

**Gate:** All existing 70 tests pass + new provider tests

### Phase 2 — Suggestion Engine (Week 2)

| # | Task | Files |
|---|------|-------|
| 2.1 | Implement text classifier (rule-based, P0) | suggestion/classifier.rs |
| 2.2 | Implement popup positioning logic | suggestion/position.rs |
| 2.3 | Wire MouseUp → debounce → classify → show popup | suggestion/engine.rs |
| 2.4 | Frontend: `SuggestionPopup` component with animation | components/SuggestionPopup.tsx |
| 2.5 | Frontend: `SuggestionChip` with icon + label | components/SuggestionChip.tsx |
| 2.6 | Wire chip clicks → invoke tool execution → in-place edit | PanelApp.tsx |
| 2.7 | Implement in-place edit micro-toast | components/EditToast.tsx |
| 2.8 | Add suggestion CSS (glass popup, chip hover, enter animation) | styles.css |

**Gate:** Suggestion popup appears for selected text, clicking "Fix grammar" edits in-place

### Phase 3 — Agent Mode (Week 2–3)

| # | Task | Files |
|---|------|-------|
| 3.1 | Implement `ToolRegistry` + `ToolExecutor` | agent/tools.rs, agent/executor.rs |
| 3.2 | Implement agent loop (multi-turn with tool calls) | agent/loop.rs |
| 3.3 | Add agent mode to ChatGPT adapter (tools param) | chatgpt.rs |
| 3.4 | Add agent mode to Claude adapter (tools param) | claude.rs |
| 3.5 | Frontend: `AgentTurnCard` component (shows tool calls) | components/AgentTurnCard.tsx |
| 3.6 | Frontend: `ProviderSelector` dropdown component | components/ProviderSelector.tsx |
| 3.7 | Frontend: `ProviderSettings` slide-over panel | components/ProviderSettings.tsx |
| 3.8 | Frontend: `ModelPicker` radio group | components/ModelPicker.tsx |
| 3.9 | Frontend: `ApiKeyInput` masked input | components/ApiKeyInput.tsx |

**Gate:** Agent mode works end-to-end: send message → AI calls tool → tool executes → AI responds

### Phase 4 — Floating Bot + Polish (Week 3)

| # | Task | Files |
|---|------|-------|
| 4.1 | Frontend: `FloatingBot` component (36×36 glass pill, draggable) | components/FloatingBot.tsx |
| 4.2 | Create floating bot window (separate Tauri window, 44×44) | window.rs |
| 4.3 | Wire bot click → open main panel, bot double-click → quick chat | PanelApp.tsx |
| 4.4 | Integration test: full flow from selection → suggestion → edit | tests/ |
| 4.5 | Permission setup wizard on first launch | components/PermissionWizard.tsx |
| 4.6 | CSS animations polish: shimmer on edit, popup enter/exit, bot hover | styles.css |
| 4.7 | Update `install.sh` for new permissions | install.sh |
| 4.8 | Update docs (README, guides, architecture) | docs/ |

**Gate:** Full demo: bot visible → select text → suggestion appears → click "Fix grammar" → text edited in-place → open bot for chat

### Phase 5 — Testing & Hardening (Week 3–4)

| # | Task |
|---|------|
| 5.1 | Mock-based unit tests for all new modules |
| 5.2 | Manual accessibility test pass (Safari, Notes, Terminal, VS Code, Mail) |
| 5.3 | Multi-display testing |
| 5.4 | Permission denied flows |
| 5.5 | Performance benchmarks (latency targets) |
| 5.6 | Edge cases: empty selection, very long text, binary data, RTL text |
| 5.7 | Security review: tool execution sandbox, path traversal, key logging |

---

## 10. Security Model

### 10.1 Tool Execution Sandbox

| Tool | Requires Confirm? | Timeout | Notes |
|------|:---:|--------|-------|
| `edit_selected_text` | No | 5s | Only edits current selection, idempotent |
| `insert_text_at_cursor` | No | 5s | Only inserts at current cursor |
| `read_file` | Path in ~ | 10s | Only allows files under home directory |
| `write_file` | **Yes** | 30s | User must confirm path + content preview |
| `run_terminal_command` | **Yes** | 30s | User must confirm command. Block: sudo, rm -rf, chmod, curl |
| `search_web` | No | 15s | Read-only HTTPS calls |

### 10.2 Data Privacy

- Selected text is sent to the AI provider (necessary for functionality)
- Selected text from password fields is never captured (AX role detection)
- API keys stored locally with 0600 permissions, never transmitted
- Session data stored in `~/.pointer/sessions/` (existing behavior)
- No telemetry, no analytics, no network calls except to chosen AI provider

---

## 11. Open Design Decisions

| Decision | Options | Recommendation |
|----------|---------|---------------|
| **Suggestion classifier** | Rule-based vs LLM vs Hybrid | Ship rule-based P0, add LLM P1 |
| **Edit fallback behavior** | AX → paste → keys vs AX only | Three-tier (AX → paste → keys) |
| **Bot icon design** | SF Symbol vs custom SVG vs animated | SF Symbol sparkles, static |
| **Multiple bot instances** | One global vs one per space | One global (simpler, less confusing) |
| **Agent max turns** | 10 vs 20 vs configurable | 10 default, configurable in settings |
| **Tool confirmation UX** | Modal dialog vs inline approval vs always-allow | Inline approval with "Always allow" toggle |
| **Pi/Kiro support** | Ship now vs wait for research | Defer to Phase 6 (post v1.0) |

---

## 12. Success Criteria (v1.0)

1. Floating bot visible on desktop, draggable, clickable → opens panel
2. Select text in Safari/Notes → suggestion popup appears in < 350ms
3. Click "Fix grammar" → text corrected in-place in the target app
4. Agent mode: ask "Fix grammar and explain the changes" → AI edits in-place AND provides explanation
5. Switch provider (ChatGPT ↔ Claude) in the dropdown → next message uses new provider
6. Missing API key → provider shows yellow dot + credential prompt
7. Cancel during streaming/agent → state resets, new message works
8. All 70 existing tests + ~88 new tests pass (158 total)
9. No new npm dependencies; 1 new Rust dependency (reqwest)
10. Works on macOS 14+ (Sonoma or newer)

---

## 13. Status Tracking

Status legend: `⬜ pending` `🟡 in progress` `🟢 done` `🔴 blocked` `⏸️ skipped`

### Overall Progress

```
Phase 0  ██████████████████████   8/8 100%  🟢
Phase 1  ░░░░░░░░░░░░░░░░░░░░   0/10  0%
Phase 2  ░░░░░░░░░░░░░░░░░░░░   0/8   0%
Phase 3  ░░░░░░░░░░░░░░░░░░░░   0/9   0%
Phase 4  ░░░░░░░░░░░░░░░░░░░░   0/8   0%
Phase 5  ░░░░░░░░░░░░░░░░░░░░   0/7   0%
─────────────────────────────────────────
Total   ██░░░░░░░░░░░░░░░░░░░   8/50 16%
```

### Phase 0 — Accessibility Foundation 🟢

| # | Task | St | Verify |
|---|------|:--:|--------|
| 0.1 | Create `accessibility/` module (reader, writer, events) | 🟢 | `ls src-tauri/src/accessibility/` → mod.rs, macos.rs, mock.rs, commands.rs. `cargo check` clean, 0 warnings |
| 0.2 | `get_selected_text(pid)` via AXUIElement FFI | 🟢 | Implemented in `macos.rs:selected_text_impl()` using AXUIElementCopyAttributeValue. FFI via ApplicationServices framework |
| 0.3 | `get_selection_bounds(pid)` for popup positioning | 🟢 | Implemented in `macos.rs:selection_bounds_impl()` using AXUIElementCopyParameterizedAttributeValue + CFDictionary parsing |
| 0.4 | `replace_selected_text(pid, text)` 3-tier fallback | 🟢 | Tier 1: AXUIElementSetAttributeValue. Tier 2: NSPasteboard osascript + CGEventPost Cmd+V fallback |
| 0.5 | `start_mouse_monitor()` CGEventTap | 🟢 | Raw CGEventTapCreate FFI + CFMachPortCreateRunLoopSource + CFRunLoop on dedicated thread |
| 0.6 | `start_selection_observer()` polling fallback | 🟢 | 300ms timer thread polls frontmost PID + AXUIElement selected_text. CGEventTap runs on runloop if available, falls back to polling |
| 0.7 | Wire accessibility into Tauri setup + 7 commands | 🟢 | `AccessibilityState` managed in Tauri. Commands: `get_frontmost_pid`, `get_selected_text_cmd`, `get_selection_bounds_cmd`, `replace_selected_text_cmd`, `check_accessibility_trusted`, `start_accessibility_monitoring`, `stop_accessibility_monitoring`. All registered in `lib.rs` handler |
| 0.8 | `AccessibilityProvider` trait + MockAccessibilityProvider | 🟢 | Trait in `mod.rs` with 7 methods. Mock in `mock.rs` with 10 tests. `cargo test` → 79 tests pass (70 existing + 9 new) |

### Phase 1 — Provider Abstraction Upgrade

| # | Task | St | Verify |
|---|------|:--:|--------|
| 1.1 | Add `reqwest` (blocking) to Cargo.toml | ⬜ | `cargo check` — reqwest in lockfile. `cargo tree | grep reqwest` |
| 1.2 | Extend `Provider` trait (kind, models, supports_agent) | ⬜ | `cargo check` — existing adapters still compile against new trait |
| 1.3 | Add `ProviderKind`, `ModelInfo`, `CredentialStatus` types | ⬜ | `cargo test provider::tests` — all serialization roundtrips pass |
| 1.4 | Refactor `ProviderInfo` with new fields | ⬜ | `cargo test` — `test_detect_providers_returns_list` passes with kind/models fields |
| 1.5 | `CredentialsStore` module (file API keys, 0600) | ⬜ | `cargo test credentials` — 6 tests. Verify file perms: `ls -la ~/.pointer/credentials/ | grep '^-rw-------'` |
| 1.6 | SSE parser module (OpenAI + Anthropic + Gemini) | ⬜ | `cargo test sse` — 8 tests (mock SSE streams, all three formats parse correctly) |
| 1.7 | `chatgpt.rs` adapter (chat first, agent later) | ⬜ | `cargo test provider::chatgpt` — 6 tests. Manual: `OPENAI_API_KEY=sk-... cargo test -- --nocapture` pings API |
| 1.8 | `claude.rs` adapter (chat first, agent later) | ⬜ | `cargo test provider::claude` — 6 tests. Manual: `ANTHROPIC_API_KEY=... cargo test -- --nocapture` pings API |
| 1.9 | `gemini.rs` adapter | ⬜ | `cargo test provider::gemini` — 4 tests. Manual: `GEMINI_API_KEY=... cargo test -- --nocapture` pings API |
| 1.10 | New Tauri commands: credential + model management | ⬜ | `cargo test` — `get_credential_status`, `set_credential`, `get_models`, `set_model`, `ping_provider` all in handler; TypeScript invoke() calls typecheck |

### Phase 2 — Suggestion Engine

| # | Task | St | Verify |
|---|------|:--:|--------|
| 2.1 | Text classifier (rule-based, P0) | ⬜ | `cargo test suggestion::classifier` — 10 tests (grammar error → FixGrammar, code → ExplainCode, short text → SearchWeb, etc.) |
| 2.2 | Popup positioning logic | ⬜ | `cargo test suggestion::position` — 6 tests (above/below/clamp-to-screen/edge-cases). Output matches expected (x,y) per screen size |
| 2.3 | MouseUp → debounce → classify → show pipeline | ⬜ | Integration: select text in Notes, within 350ms `[pointer] suggestion: [FixGrammar, Summarize]` in logs |
| 2.4 | `SuggestionPopup` component + CSS animation | ⬜ | `npm run panel:dev` — select text → glass popup fades in. `npm run typecheck` clean. No React warnings in console |
| 2.5 | `SuggestionChip` with icon + label | ⬜ | Each chip renders: icon SVG + label text. Hover state visible. Click fires `onAction` |
| 2.6 | Chip click → invoke tool → in-place edit | ⬜ | Click "Fix grammar" on "teh quikc fox" → text replaced with "the quick fox" in target app. DevTools shows invoke call + response |
| 2.7 | In-place edit micro-toast | ⬜ | After edit: "✓ Fixed 3 words" toast appears near edit location, fades after 2s. Toast never steals focus |
| 2.8 | Suggestion CSS (glass popup, chips, enter animation) | ⬜ | Popup: `backdrop-filter: blur(40px)`, `border-radius: 16px`, `@keyframes popup-enter`. Chips: `transition: background 0.12s`. Dark mode matches panel |

### Phase 3 — Agent Mode

| # | Task | St | Verify |
|---|------|:--:|--------|
| 3.1 | `ToolRegistry` + `ToolExecutor` | ⬜ | `cargo test agent::tools` — 5 tests (all tools registered, params validate, risk levels correct). `cargo test agent::executor` — 8 tests |
| 3.2 | Agent loop (multi-turn with tool calls) | ⬜ | `cargo test agent::loop` — 6 tests (single-turn, multi-turn with tool, max-turns exceeded, cancel mid-loop, tool error recovery) |
| 3.3 | Agent mode: ChatGPT adapter (tools param) | ⬜ | `cargo test provider::chatgpt::agent` — request body includes `"tools":[...]` and `"tool_choice":"auto"`. Response parses `tool_calls` |
| 3.4 | Agent mode: Claude adapter (tools param) | ⬜ | `cargo test provider::claude::agent` — request body includes `"tools":[...]`. Response parses `content_block` with `type:"tool_use"` |
| 3.5 | `AgentTurnCard` component (visualize tool calls) | ⬜ | Agent chat shows: tool name badge, params summary, result/error. Card collapses on click. `npm run typecheck` clean |
| 3.6 | `ProviderSelector` dropdown component | ⬜ | Header shows dropdown. Click → list of providers with icons + status dots. Select → updates `state.provider`. Keyboard: Tab + Enter works |
| 3.7 | `ProviderSettings` slide-over panel | ⬜ | Gear icon → slide-over from right. Shows per-provider config. Close button + click-outside dismiss. Scrolls if content overflows |
| 3.8 | `ModelPicker` radio group | ⬜ | Per-provider model list. Selected model highlighted. Change → `set_model` invoked. Disabled during streaming |
| 3.9 | `ApiKeyInput` masked input | ⬜ | Input type=password. Show/hide toggle. "Found in env" badge if env var set. Save → `set_credential` invoked. Input clears on provider switch |

### Phase 4 — Floating Bot + Polish

| # | Task | St | Verify |
|---|------|:--:|--------|
| 4.1 | `FloatingBot` component (36×36 glass pill, draggable) | ⬜ | Bot visible on desktop. Drag moves it. Hover: scale 1.08 + accent glow. Click: opens panel. `npm run typecheck` clean |
| 4.2 | Floating bot window (separate Tauri window, 44×44) | ⬜ | Second Tauri window with label `"bot"`. `decorations(false)`, `transparent(true)`, `always_on_top(true)`. Position persists in settings |
| 4.3 | Bot click → open panel, double-click → quick chat | ⬜ | Single-click: `set_focus()` on main panel. Double-click (<400ms between clicks): open panel + focus composer. Right-click: context menu |
| 4.4 | Integration test: selection → suggestion → edit | ⬜ | Full flow in Notes: select text → popup appears → click chip → text replaced. Screenshot evidence before/after |
| 4.5 | Permission setup wizard on first launch | ⬜ | Delete `~/.pointer/settings.json`, launch → wizard appears with 3 permission cards. Grant each → card turns green. Skip → limited mode banner |
| 4.6 | CSS animations polish (shimmer, popup, bot hover) | ⬜ | Edit shimmer: 200ms gradient sweep. Popup: 180ms scale+fade. Bot: 150ms scale hover. All respect `prefers-reduced-motion` |
| 4.7 | Update `install.sh` for new permissions | ⬜ | `bash scripts/install.sh` runs clean. Prints permission instructions. `tccutil` hints for reset |
| 4.8 | Update docs (README, guides, architecture) | ⬜ | README has "Permissions" section. `docs/architecture/` updated. `docs/guides/provider.md` explains API key setup |

### Phase 5 — Testing & Hardening

| # | Task | St | Verify |
|---|------|:--:|--------|
| 5.1 | Mock-based unit tests for all new modules | ⬜ | `cargo test` — all ~158 tests pass (70 existing + ~88 new). 0 skipped, 0 ignored |
| 5.2 | Manual accessibility test pass (5 target apps) | ⬜ | Checklist complete: ✓ Safari ✓ Notes ✓ Terminal ✓ VS Code ✓ Mail. Each: selection detected, popup positioned, edit works |
| 5.3 | Multi-display testing | ⬜ | External monitor: popup on correct display. Window drag across displays. Bot position saved per display configuration |
| 5.4 | Permission denied flow testing | ⬜ | Revoke Accessibility → selection returns empty → "Grant Accessibility permission" prompt. Revoke Input Monitoring → CGEventTap falls back to polling |
| 5.5 | Performance benchmarks (latency targets) | ⬜ | Selection→popup <350ms. Chip→edit complete <500ms. Agent tool turn <3s. Idle memory <120MB. Event tap CPU <0.5% |
| 5.6 | Edge cases (empty, long, binary, RTL text) | ⬜ | Empty selection: no popup. 5000-char selection: truncated preview. Binary in clipboard: handled gracefully. RTL text: popup positions correctly |
| 5.7 | Security review (sandbox, traversal, key logging) | ⬜ | `read_file` restricted to `~/.pointer/`. `run_terminal_command` confirms before sudo/rm/chmod. API keys masked in logs. Cred file 0600 |

### Pre-existing (Baseline)

| # | Metric | St | Verify |
|---|--------|:--:|--------|
| — | 79 Rust tests | 🟢 | `cd src-tauri && cargo test` — 79 passed, 0 failed (70 existing + 9 new mock tests) |
| — | TypeScript check | 🟢 | `npx tsc --noEmit` — 0 errors |
| — | Vite build | 🟢 | `npx vite build` — 48 modules, ~350ms |
| — | `cargo build --release` | 🟢 | `cd src-tauri && cargo build --release` — succeeds |
| — | `npx tauri build` | 🟢 | `npx tauri build` — bundle created, no DMG errors |

### Blockers

| # | Issue | St | Notes |
|---|-------|:--:|-------|
| — | None yet | — | |

---

### Quick Verification Cheat-Sheet

```bash
# ── Rust (run from project root) ──────────────────────────

cd src-tauri

# Full test suite (must pass before marking any phase done)
cargo test

# Specific module tests
cargo test accessibility          # Phase 0
cargo test provider               # Phase 1
cargo test credentials            # Phase 1
cargo test sse                    # Phase 1
cargo test suggestion             # Phase 2
cargo test agent                  # Phase 3

# Type-check only (fast)
cargo check

# ── Frontend (run from project root) ──────────────────────

npx tsc --noEmit                  # TypeScript check
npx vite build                    # Production build

# ── Full app build ────────────────────────────────────────

npx tauri build                   # Creates .app bundle (no DMG)

# ── Permission reset (for re-testing) ─────────────────────

tccutil reset Accessibility com.pointer.panel
tccutil reset ScreenCapture com.pointer.panel
tccutil reset ListenEvent com.pointer.panel

# ── Run panel in dev mode (with hot reload) ───────────────

npm run panel:dev                 # Tauri dev server + React HMR

# ── Run the agent CLI directly ────────────────────────────

node src/agent/pointer-drawer.js --text
node src/agent/pointer-drawer.js --region

# ── Check API connectivity ────────────────────────────────

curl -s https://api.openai.com/v1/models \
  -H "Authorization: Bearer $OPENAI_API_KEY" | jq '.data[:3][].id'

curl -s https://api.anthropic.com/v1/messages \
  -H "x-api-key: $ANTHROPIC_API_KEY" \
  -H "anthropic-version: 2023-06-01" \
  -d '{"model":"claude-3-haiku-20240307","max_tokens":1,"messages":[{"role":"user","content":"ping"}]}'

# ── Check credential file permissions ─────────────────────

ls -la ~/.pointer/credentials/
# Expected: -rw-------  for all .key files
```
