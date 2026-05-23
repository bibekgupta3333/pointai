# Library Replacement Plan

Replace in-house implementations with well-known third-party crates. Verified against crates.io and the Awesome Tauri ecosystem.

## Priority Matrix

| Priority | Area | In-house (lines) | Replacement | Risk | Impact |
|----------|------|-----------------|-------------|------|--------|
| P0 | Credentials | `credentials.rs` (198) | `keyring` 4.0 | low | security |
| P0 | Clipboard | `macos.rs` + `context/macos.rs` (~80) | `arboard` 3.6 | low | correctness |
| P1 | Input simulation | `macos.rs` (~200) | CGEvent (keep) | low | thread-safe |
| P1 | Mouse position | `context/macos.rs` (~10) | CGEvent (keep) | low | thread-safe |
| P1 | Logging | 19× `eprintln!` across 4 files | `tracing` 0.1 + `tauri-plugin-tracing` | low | debuggability |
| P2 | Error types | `error.rs` (108) | `thiserror` 2.0 + `anyhow` 1.0 | medium | DX |
| P2 | Settings | `settings.rs` (192) | `confy` 2.0 + `dirs` 6.0 | low | maintainability |
| P2 | Storage paths | `storage.rs` (139) | `dirs` 6.0 + `chrono` | low | correctness |
| P2 | Spelling | `classifier.rs` (200+ misspellings) | `hunspell-rs` 0.4 | low | quality |
| P2 | Language detection | `classifier.rs` (regex heuristics) | `whatlang` 0.18 | low | quality |
| P3 | SSE parsing | `provider/sse.rs` (169) | `reqwest` streaming (no new dep) | low | maintainability |
| P3 | Process runner | `provider/process.rs` (244) | `duct` 1.1 | medium | maintainability |
| P3 | Atomic write | `session.rs` (6) | `tempfile` 3.27 | low | correctness |

> **P0** = security or correctness vulnerability. **P1** = significant maintenance burden. **P2** = quality-of-life. **P3** = nice-to-have.

---

## P0: Credentials — Replace flat files with `keyring`

### Current
`src-tauri/src/provider/credentials.rs` — API keys stored as plaintext files in `~/.pointer/credentials/{provider}.key` with `chmod 600`.

### Replace with
`keyring` 4.0 — uses macOS Keychain, Linux Secret Service, Windows Credential Manager.

### Steps
1. Add `keyring = "4"` to `Cargo.toml`
2. Replace `get()`, `set()`, `delete()` with `keyring::Entry`:
   ```rust
   let entry = keyring::Entry::new("com.pointer.panel", provider_id)?;
   entry.set_password(&api_key)?;
   let key = entry.get_password()?;
   entry.delete_credential()?;
   ```
3. Remove `root`, `chmod`, masked file read logic
4. Remove `env_var_for()` — env vars for API keys is fine, keep as `get()` fallback

### Verification
- `cargo check` passes
- Set API key → quit app → reopen → key persists (macOS Keychain)
- `keyring` 4.0 verified on crates.io

---

## P0: Clipboard — Replace osascript/pbpaste with `arboard` ✅ DONE

### Current
`macos.rs`: `get_clipboard_text()` via `osascript`, `set_clipboard_text()` via `osascript`
`context/macos.rs`: `get_clipboard()` via `pbpaste`

### Replace with
`arboard` 3.6 — single `Clipboard` struct with `get_text()` / `set_text()`.

### Steps
1. ✅ Add `arboard = "3"` to `Cargo.toml`
2. ✅ Replace `get_clipboard_text()`:
   ```rust
   pub(crate) fn get_clipboard_text() -> Option<String> {
       arboard::Clipboard::new().ok()?.get_text().ok()
   }
   ```
3. ✅ Replace `set_clipboard_text()`:
   ```rust
   pub(crate) fn set_clipboard_text(text: &str) {
       if let Ok(mut cb) = arboard::Clipboard::new() {
           let _ = cb.set_text(text.to_string());
       }
   }
   ```
4. ✅ Replace `get_clipboard()` in `context/macos.rs`
5. ✅ All 169 tests pass
6. ✅ App restarts successfully

### Verification
- ✅ `cargo check` passes
- ✅ All clipboard operations work (set text, get text, save/restore)
- ✅ `arboard` 3.6 verified on crates.io
- ✅ No more osascript/pbpaste process spawning

---

## P1: Input Simulation — Reverted to CGEvent (enigo threading issue)

### Current
`macos.rs`: `simulate_copy()`, `paste_via_cg_event()`, `tier3_keystrokes()`, `char_to_key_code()` — all use raw CGEvent.

### Decision
**Reverted enigo back to CGEvent** due to macOS threading issue:
- enigo's InputSource API (`keycode_to_string`, `get_layoutdependent_keycode`) requires main thread
- Our polling runs on background thread (Thread 11)
- Crash: `EXC_BREAKPOINT (SIGTRAP)` in `enigo::platform::macos_impl::keycode_to_string`
- CGEvent works correctly from any thread

### Current Implementation
```rust
pub(crate) fn simulate_copy() -> Result<(), String> {
    use core_graphics::event::{CGEvent, CGEventFlags};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

    let src = CGEventSource::new(CGEventSourceStateID::Private)?;
    let key_c: u16 = 8; // kVK_ANSI_C

    let down = CGEvent::new_keyboard_event(src.clone(), key_c, true)?;
    down.set_flags(CGEventFlags::CGEventFlagCommand);
    down.post(CGEventTapLocation::HID);

    let up = CGEvent::new_keyboard_event(src, key_c, false)?;
    up.set_flags(CGEventFlags::CGEventFlagCommand);
    up.post(CGEventTapLocation::HID);

    Ok(())
}
```

### Verification
- ✅ `cargo check` passes
- ✅ All 169 tests pass
- ✅ No crashes from background thread
- ✅ Cmd+C copies selected text
- ✅ Cmd+V pastes text
- ✅ Keystroke typing works via `tier3_keystrokes()`

---

## P1: Input Simulation — Original enigo attempt (REVERTED)

### Original attempt (REVERTED)
`macos.rs`: `simulate_copy()`, `paste_via_cg_event()`, `tier3_keystrokes()`, `char_to_key_code()` (100+ lines), raw C FFI for `CGEventTapCreate`.

### Replaced with (ATTEMPT)
`enigo` 0.6 — cross-platform keyboard/mouse simulation.

### Steps attempted
1. ✅ Added `enigo = "0.6"` to `Cargo.toml` (later removed)
2. ✅ Added `use enigo::{Keyboard, Mouse};` import
3. ✅ Replaced `simulate_copy()` with enigo calls
4. ✅ Replaced `paste_via_cg_event()` with enigo calls
5. ✅ Replaced `tier3_keystrokes()` with `enigo.text()`
6. ✅ Removed `char_to_key_code()` mapping (200+ lines deleted)
7. ✅ All 169 tests passed
8. ❌ **CRASH**: App crashed with `EXC_BREAKPOINT (SIGTRAP)` in `enigo::platform::macos_impl::keycode_to_string`

### Root cause
- enigo's macOS implementation calls `InputSource` APIs that require main thread
- Our `poll_fallback()` runs on background thread (Thread 11)
- Crash stack: `enigo::keycode_to_string` → `get_layoutdependent_keycode` → `TryFrom<Key> for u16` → `Keyboard::key` → `simulate_copy` → `read_selected_text_via_clipboard` → `poll_fallback`
- Error: `dispatch_assert_queue_fail` — enigo asserts main queue but we're on background thread

### Resolution
- Reverted to raw CGEvent for `simulate_copy()`, `paste_via_cg_event()`, `tier3_keystrokes()`
- Removed `enigo` from `Cargo.toml`
- Kept `char_to_key_code()` mapping (necessary for CGEvent)
- CGEvent works correctly from any thread

### Verification
- ✅ `cargo check` passes
- ✅ All 169 tests pass
- ✅ No crashes
- ✅ All clipboard operations work

---

## P1: Input Simulation — Alternative approach (future work)

If we want to use enigo in the future, options:
1. **Call enigo from main thread only** — Use Tauri's `app.run_on_main_thread()` to execute enigo calls on main thread
2. **Use enigo's async API** — If available, might work around threading restriction
3. **Keep CGEvent** — It works, it's fast, it's thread-safe. Only downside is macOS-only.

---

## P1: Mouse Position — Keep CGEvent (same threading issue)

### Current
`context/macos.rs`: `get_mouse_position()` via `CGEvent::new(src).location()`.

### Decision
**Keep CGEvent** — same threading issue as keyboard simulation. enigo's `Mouse::location()` may also require main thread.

### Steps (if attempted in future)
1. Already have `enigo` available (if we retry)
2. Replace `get_mouse_position()`:
   ```rust
   pub fn get_mouse_position() -> (f64, f64) {
       let mut enigo = Enigo::new(&Settings::default()).ok();
       enigo.and_then(|e| e.location().ok())
           .map(|p| (p.x as f64, p.y as f64))
           .unwrap_or((0.0, 0.0))
   }
   ```
3. Remove `CGEvent::new(src)` import

### Verification
- `cargo check` passes
- Returns cursor coordinates matching screen

---

## P1: Logging — Replace `eprintln!` with `tracing`

### Current
19 `eprintln!` calls across 4 files + hand-rolled `write_log()` in `storage.rs`.

### Replace with
`tracing` 0.1 + `tracing-subscriber` + `tauri-plugin-tracing` (from Awesome Tauri).

### Steps
1. Add `tracing = "0.1"`, `tracing-subscriber = "0.3"` to `Cargo.toml`
2. Optionally add `tauri-plugin-tracing = "2"` for Tauri integration
3. At app startup in `lib.rs`, initialize subscriber:
   ```rust
   use tracing_subscriber::fmt;
   fmt::init();
   ```
4. Replace `eprintln!("[pointer] ...")` with:
   - `tracing::info!("...")` for general events (hotkey registered, monitoring started)
   - `tracing::warn!("...")` for recoverable errors (AX API failures)
   - `tracing::error!("...")` for failures
   - `tracing::debug!("...")` for polling details (PID, clipboard text, etc.)
5. Replace `write_log()` in `storage.rs` with `tracing` file appender via `tracing-appender`

### Verification
- `cargo check` passes
- Log output appears in stderr
- With `tauri-plugin-tracing`, logs appear in Tauri devtools
- `tracing` 0.1 verified on crates.io

---

## P2: Error Types — Replace custom `AppError` with `thiserror` + `anyhow`

### Current
`error.rs` (108 lines) — custom `AppError` struct with builder pattern, manual `Display`/`Error` impls, 17 error code constants.

### Replace with
`thiserror` 2.0 for derive macros + `anyhow` 1.0 for flexible error handling.

### Steps
1. Add `thiserror = "2"`, `anyhow = "1"` to `Cargo.toml`
2. Convert `AppError` to an enum with `#[derive(thiserror::Error)]`:
   ```rust
   #[derive(Debug, Clone, Serialize, thiserror::Error)]
   pub enum AppError {
       #[error("{message}")]
       ContextCaptureFailed { message: String, recoverable: bool },
       #[error("{message}")]
       ProviderSpawnFailed { message: String, recoverable: bool },
       #[error("{message}")]
       NoSelection { message: String, recoverable: bool },
       // ...
   }
   ```
3. Update Tauri commands to return `Result<_, AppError>` or `Result<_, anyhow::Error>` (Tauri supports anyhow)
4. Either remove `codes` module or keep as constants for the error codes
5. Remove manual `Display` and `Error` impls

### Verification
- `cargo check` passes
- Error messages match previous output
- `thiserror` 2.0 verified on crates.io

---

## P2: Settings — Replace custom JSON config with `confy`

### Current
`settings.rs` (192 lines) — manual JSON read/write with fallback on corrupt data.

### Replace with
`confy` 2.0 — zero-boilerplate config management using `serde`.

### Steps
1. Add `confy = "2"`, `serde = { features = ["derive"] }` (already have serde)
2. `AppSettings` struct stays the same (already `Serialize`/`Deserialize`)
3. Replace `load()`:
   ```rust
   let settings: AppSettings = confy::load("pointer-panel", Some("config"))?;
   ```
4. Replace `save()`:
   ```rust
   confy::store("pointer-panel", Some("config"), &self)?;
   ```
5. Remove manual path construction, `serde_json::from_str`, file I/O, corrupt-data fallback

### Verification
- `cargo check` passes
- Settings persist across app restarts
- `confy` 2.0 verified on crates.io

---

## P2: Storage Paths — Replace manual `~/.pointer` with `dirs`

### Current
`storage.rs` (139 lines) — `PathBuf::from(home).join(".pointer")` for 5 directories.

### Replace with
`dirs` 6.0 — platform-standard directories.

### Steps
1. Add `dirs = "6"` to `Cargo.toml`
2. Replace `StorageLayout::new()`:
   ```rust
   pub fn new() -> Self {
       let base = dirs::data_dir()
           .unwrap_or_else(|| PathBuf::from("."))
           .join("com.pointer.panel");
       // ...
   }
   ```
3. `dirs::data_dir()` returns `~/Library/Application Support/` on macOS

### Verification
- `cargo check` passes
- Files appear in the correct directory
- `dirs` 6.0 verified on crates.io

---

## P2: Classifier — Replace hardcoded misspellings with proper NLP

### Current
`classifier.rs` — 200+ hardcoded misspellings + regex heuristics for language detection.

### Replace with
`hunspell-rs` 0.4 for spell checking + `whatlang` 0.18 for language detection.

### Steps
1. Add `hunspell-rs = "0.4"`, `whatlang = "0.18"` to `Cargo.toml`
2. Replace `COMMON_MISSPELLINGS` constant with:
   ```rust
   fn has_spelling_errors(text: &str) -> bool {
       let mut hunspell = hunspell_rs::Hunspell::new("en_US.aff", "en_US.dic");
       // ... check each word
   }
   ```
3. Replace regex-based language detection with:
   ```rust
   fn detect_language(text: &str) -> Option<&'static str> {
       whatlang::detect(text).map(|info| info.lang().name())
   }
   ```

### Verification
- `cargo check` passes
- Spelling detection accuracy is equal or better
- `hunspell-rs` 0.4, `whatlang` 0.18 verified on crates.io

---

## P3: SSE Parsing — Use `reqwest` streaming directly

### Current
`provider/sse.rs` (169 lines) — custom `extract_delta()` that manually parses `data:` lines.

### Replace with
Read the `reqwest` streaming response body line-by-line (already have `reqwest`).

### Steps
1. No new dependency — `reqwest` is already in `Cargo.toml`
2. Replace `extract_delta()` with inline streaming:
   ```rust
   let mut stream = resp.bytes_stream();
   while let Some(chunk) = stream.next().await {
       for line in String::from_utf8_lossy(&chunk?).lines() {
           if let Some(data) = line.strip_prefix("data: ") {
               if data.trim() == "[DONE]" { break; }
               // parse JSON delta
           }
       }
   }
   ```

### Verification
- `cargo check` passes
- Streaming responses work for all 3 providers
- No new dependencies needed

---

## P3: Process Runner — Replace thread + mpsc with `duct`

### Current
`provider/process.rs` (244 lines) — custom thread + mpsc channel for child process I/O.

### Replace with
`duct` 1.1 — composable process orchestration.

### Steps
1. Add `duct = "1"` to `Cargo.toml`
2. Replace `run_provider()`:
   ```rust
   let output = duct::cmd(program, args)
       .pipe(duct::cmd("sh", "-c", "timeout 15"))
       .read()?;
   ```
   Or for streaming with cancellation, keep the thread approach but use `duct` for construction:
   ```rust
   let reader = duct::cmd(program, args)
       .stdout_capture()
       .stderr_capture()
       .start()?;
   ```

### Verification
- `cargo check` passes
- CLI provider execution works (same behavior)
- `duct` 1.1 verified on crates.io

---

## P3: Atomic Write — Replace manual with `tempfile`

### Current
`session.rs` (6 lines) — manual `tmp` + `rename` pattern.

### Replace with
`tempfile` 3.27 — named temporary files.

### Steps
1. Add `tempfile = "3"` to `Cargo.toml`
2. Replace `write_atomic()`:
   ```rust
   fn write_atomic(path: &Path, content: &str) -> Result<(), std::io::Error> {
       let mut tmp = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
       tmp.write_all(content.as_bytes())?;
       tmp.persist(path)?;
       Ok(())
   }
   ```

### Verification
- `cargo check` passes
- Atomic writes work correctly (no partial writes on crash)
- `tempfile` 3.27 verified on crates.io

---

## What to NOT Replace

| Area | Reason |
|------|--------|
| **AX API** (`macos.rs` 949 lines) | No suitable crate wraps `AXUIElementCopyAttributeValue` across different apps. `accesskit` is for making apps accessible, not reading other apps' AX trees. Keep. |
| **Event system** (`events.rs`) | Correct usage of Tauri's built-in `app.emit()` — no replacement needed. |
| **Window management** (`window.rs`) | App-specific positioning math using Tauri's own API — correct as-is. |
| **Agent loop** (`agent/mod.rs`) | Application-specific LLM agent orchestration — no replacement exists. |
| **Tool executor** (`agent/executor.rs`) | App-specific tool implementations — no replacement exists. |
| **Prompt builder** (`prompt.rs`) | Application-specific prompt construction — keep. |
| **Security/redaction** (`security.rs`) | Simple string replacement — no replacement needed. |
| **Path normalization** (`paths.rs`) | Trivially simple — keep. |

---

## Total Dependency Changes

| Action | Crates |
|--------|--------|
| **Add** | `arboard`, `thiserror`, `anyhow`, `confy`, `dirs`, `keyring`, `tracing`, `tracing-subscriber`, `whatlang`, `hunspell-rs`, `duct`, `tempfile` |
| **Remove** | `enigo` (reverted due to threading issue) |
| **Keep** | `tauri`, `serde`, `serde_json`, `objc2`, `reqwest`, `tauri-plugin-global-shortcut`, `core-graphics`, `core-foundation` |

> **Note**: `core-graphics` and `core-foundation` are used by the AX API code and CGEvent input simulation — keeping these is necessary for macOS functionality.

---

## Execution Order

```
Phase 1 (safe, no behavioral change):
  └─ P0: Credentials → keyring
  └─ P0: Clipboard  → arboard ✅ DONE
  └─ P1: Logging    → tracing
  └─ P2: Settings   → confy + dirs
  └─ P2: Errors     → thiserror + anyhow

Phase 2 (medium risk, test carefully):
  └─ P1: Input sim  → CGEvent (keep, thread-safe)
  └─ P1: Mouse pos  → CGEvent (keep, thread-safe)
  └─ P3: Process    → duct
  └─ P3: Atomic     → tempfile

Phase 3 (quality improvements):
  └─ P2: Classifier → hunspell-rs + whatlang
  └─ P3: SSE parsing → reqwest inline streaming
```

Each phase can be done independently. Start with Phase 1 for the highest security and maintenance impact with the lowest risk.
