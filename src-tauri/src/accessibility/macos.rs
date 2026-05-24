use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use core_foundation::base::{CFTypeRef, TCFType, CFIndex};
use core_foundation::runloop::CFRunLoop;
use core_foundation::string::CFString;
use tauri::Emitter;

use super::{AccessibilityEvent, AccessibilityProvider, SelectionBounds};

type CFStringRef = CFTypeRef;

// Cooldown period after hotkey press (ms) - prevents polling from firing duplicate events
const HOTKEY_COOLDOWN_MS: u64 = 500;

#[derive(Default)]
pub struct MacAccessibilityProvider {
    running: Arc<AtomicBool>,
    hotkey_cooldown: Arc<AtomicU64>, // Timestamp of last hotkey press (ms since epoch)
}

impl MacAccessibilityProvider {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
            hotkey_cooldown: Arc::new(AtomicU64::new(0)),
        }
    }

    /// Set cooldown timestamp when hotkey is pressed
    pub fn set_hotkey_cooldown(&self) {
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        self.hotkey_cooldown.store(timestamp, Ordering::SeqCst);
    }

    /// Check if we're still in cooldown period after hotkey press
    fn in_hotkey_cooldown(&self) -> bool {
        let last_hotkey = self.hotkey_cooldown.load(Ordering::SeqCst);
        let now = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as u64;
        is_in_cooldown(last_hotkey, now, HOTKEY_COOLDOWN_MS)
    }
}

/// Pure: check if we're still in cooldown period after hotkey press
fn is_in_cooldown(last_hotkey: u64, now: u64, cooldown_ms: u64) -> bool {
    if last_hotkey == 0 {
        return false;
    }
    now.saturating_sub(last_hotkey) < cooldown_ms
}

impl AccessibilityProvider for MacAccessibilityProvider {
    fn frontmost_pid(&self) -> Option<i32> {
        frontmost_pid_impl()
    }

    fn selected_text(&self, pid: i32) -> Result<Option<String>, String> {
        selected_text_impl(pid)
    }

    fn selection_bounds(&self, pid: i32) -> Result<Option<SelectionBounds>, String> {
        selection_bounds_impl(pid)
    }

    fn replace_selected_text(&self, pid: i32, text: &str) -> Result<(), String> {
        replace_selected_text_impl(pid, text)
    }

    fn is_trusted(&self) -> bool {
        trusted_impl()
    }

    fn start_monitoring(&self, tx: mpsc::Sender<AccessibilityEvent>) -> Result<(), String> {
        if self.running.load(Ordering::SeqCst) {
            return Ok(());
        }
        self.running.store(true, Ordering::SeqCst);
        let running = self.running.clone();
        let hotkey_cooldown = self.hotkey_cooldown.clone();

        eprintln!("[pointer] MacAccessibilityProvider::start_monitoring spawning thread");
        thread::spawn(move || {
            eprintln!("[pointer] monitoring thread alive, calling start_event_thread");
            start_event_thread(running, hotkey_cooldown, tx);
            eprintln!("[pointer] monitoring thread: start_event_thread returned");
        });

        Ok(())
    }

    fn stop_monitoring(&self) {
        self.running.store(false, Ordering::SeqCst);
    }

    fn is_secure_field(&self, pid: i32) -> Result<bool, String> {
        is_secure_text_field(pid)
    }
}

// ── FFI declarations ─────────────────────────────────────────────────

type AXError = i32;

#[allow(non_upper_case_globals)]
const kAXErrorSuccess: AXError = 0;
#[allow(non_upper_case_globals)]
const kAXErrorAttributeUnsupported: AXError = -25205;
#[allow(non_upper_case_globals)]
const kAXErrorNoValue: AXError = -25212;

extern "C" {
    fn AXUIElementCreateApplication(pid: i32) -> CFTypeRef;
    fn AXUIElementCopyAttributeValue(
        element: CFTypeRef,
        attribute: CFTypeRef,   // CFStringRef
        value: *mut CFTypeRef,
    ) -> AXError;
    fn AXUIElementSetAttributeValue(
        element: CFTypeRef,
        attribute: CFTypeRef,   // CFStringRef
        value: CFTypeRef,
    ) -> AXError;
    fn AXUIElementCopyParameterizedAttributeValue(
        element: CFTypeRef,
        parameterized_attribute: CFTypeRef,  // CFStringRef
        parameter: CFTypeRef,
        result: *mut CFTypeRef,
    ) -> AXError;
    fn AXIsProcessTrusted() -> bool;

    // AXObserver (use opaque pointer — no extern types in stable Rust)
    fn AXObserverCreate(
        application: i32,
        callback: Option<
            unsafe extern "C" fn(
                observer: *mut std::ffi::c_void,
                element: CFTypeRef,
                notification: CFStringRef,
                user_info: *mut std::ffi::c_void,
            ),
        >,
        out_observer: *mut *mut std::ffi::c_void,
    ) -> AXError;
    fn AXObserverAddNotification(
        observer: *mut std::ffi::c_void,
        element: CFTypeRef,
        notification: CFStringRef,
        user_info: *mut std::ffi::c_void,
    ) -> AXError;
    fn AXObserverGetRunLoopSource(
        observer: *mut std::ffi::c_void,
    ) -> CFTypeRef;

    // CGEventTap
    fn CGEventTapCreate(
        tap: u32,
        place: u32,
        options: u32,
        events_of_interest: u64,
        callback: Option<
            unsafe extern "C" fn(
                proxy: CFTypeRef,
                event_type: u32,
                event: CFTypeRef,
                user_info: *mut std::ffi::c_void,
            ) -> CFTypeRef,
        >,
        user_info: *mut std::ffi::c_void,
    ) -> CFTypeRef;  // CFMachPortRef
    fn CGEventTapEnable(tap: CFTypeRef, enable: bool);
    fn CFMachPortCreateRunLoopSource(
        allocator: CFTypeRef,
        port: CFTypeRef,
        order: CFIndex,
    ) -> CFTypeRef;  // CFRunLoopSourceRef
    fn CFRunLoopAddSource(
        rl: CFTypeRef,
        source: CFTypeRef,
        mode: CFTypeRef,
    );
}

fn attr(name: &str) -> CFString {
    CFString::new(name)
}

fn attr_ref(cf: &CFString) -> CFTypeRef {
    cf.as_concrete_TypeRef() as CFTypeRef
}

fn get_app_element(pid: i32) -> Result<CFTypeRef, String> {
    let app = unsafe { AXUIElementCreateApplication(pid) };
    if app.is_null() {
        return Err("AXUIElementCreateApplication returned null".into());
    }
    Ok(app)
}

fn get_focused_element(app: CFTypeRef) -> Result<CFTypeRef, String> {
    let mut focused: CFTypeRef = std::ptr::null();
    let a = attr("AXFocusedUIElement");
    let err = unsafe { AXUIElementCopyAttributeValue(app, attr_ref(&a), &mut focused) };

    if err != kAXErrorSuccess {
        return Err(format!("AXFocusedUIElement failed: {}", err));
    }
    if focused.is_null() {
        return Err("no focused element".into());
    }
    Ok(focused)
}

unsafe fn release(cf: CFTypeRef) {
    if !cf.is_null() {
        core_foundation::base::CFRelease(cf);
    }
}

// ── Frontmost PID ───────────────────────────────────────────────────

pub(crate) fn frontmost_pid_impl() -> Option<i32> {
    let out = std::process::Command::new("osascript")
        .arg("-e")
        .arg("tell application \"System Events\" to get unix id of first process whose frontmost is true")
        .output()
        .ok()?;

    if !out.status.success() {
        return None;
    }
    parse_pid_output(&out.stdout)
}

/// Pure: parse osascript PID output to integer
fn parse_pid_output(output: &[u8]) -> Option<i32> {
    let s = String::from_utf8_lossy(output).trim().to_string();
    s.parse().ok()
}

// ── Reader ─────────────────────────────────────────────────────────

pub fn selected_text_impl(pid: i32) -> Result<Option<String>, String> {
    unsafe {
        let app = get_app_element(pid)?;

        // Strategy 1: Try AXSelectedText on the focused UI element
        if let Ok(focused) = get_focused_element(app) {
            let result = read_ax_selected_text_no_release(focused);
            release(focused);
            if let Ok(Some(ref text)) = result {
                if !text.trim().is_empty() {
                    eprintln!("[pointer] text: strat1 found '{}...'", &text[..text.len().min(60)]);
                    release(app);
                    return result;
                }
            }
        }

        // Strategy 2: Try AXSelectedText on the focused window
        if let Ok(window) = get_focused_window(app) {
            let result = read_ax_selected_text_no_release(window);
            if let Ok(Some(ref text)) = result {
                if !text.trim().is_empty() {
                    release(window);
                    release(app);
                    return result;
                }
            }

            // Strategy 2b: Deep search within the window's children
            let result = read_ax_selected_text_deep(window);
            release(window);
            if let Ok(Some(ref text)) = result {
                if !text.trim().is_empty() {
                    eprintln!("[pointer] text: strat2b (deep) found '{}...'", &text[..text.len().min(60)]);
                    release(app);
                    return result;
                }
            }
        }

        // Strategy 3: Try AXSelectedText directly on the application
        let result = read_ax_selected_text_no_release(app);
        release(app);
        if let Ok(Some(ref text)) = result {
            if !text.trim().is_empty() {
                eprintln!("[pointer] text: strat3 found '{}...'", &text[..text.len().min(60)]);
            }
        }
        result
    }
}

/// Recursively search for AXSelectedText in an element's children (up to 3 levels deep).
unsafe fn read_ax_selected_text_deep(element: CFTypeRef) -> Result<Option<String>, String> {
    // First, check this element
    let direct = read_ax_selected_text_no_release(element);
    if let Ok(Some(ref text)) = direct {
        if !text.trim().is_empty() {
            return direct;
        }
    }

    // Check children (AXChildren)
    let mut children_val: CFTypeRef = std::ptr::null();
    let a = attr("AXChildren");
    let err = AXUIElementCopyAttributeValue(element, attr_ref(&a), &mut children_val);
    if err == kAXErrorSuccess && !children_val.is_null() {
        let cf_array: core_foundation::array::CFArray<CFTypeRef> = core_foundation::array::CFArray::wrap_under_create_rule(children_val as *const _);
        let count = cf_array.len();
        for i in 0..count.min(20) {
            if let Some(child) = cf_array.get(i) {
                let child_ref: CFTypeRef = *child;
                let result = read_ax_selected_text_no_release(child_ref);
                if let Ok(Some(ref text)) = result {
                    if !text.trim().is_empty() {
                        return result;
                    }
                }
                // Recurse one more level for children of children
                let mut grandchildren: CFTypeRef = std::ptr::null();
                let a2 = attr("AXChildren");
                let err2 = AXUIElementCopyAttributeValue(child_ref, attr_ref(&a2), &mut grandchildren);
                if err2 == kAXErrorSuccess && !grandchildren.is_null() {
                    let gc_array: core_foundation::array::CFArray<CFTypeRef> = core_foundation::array::CFArray::wrap_under_create_rule(grandchildren as *const _);
                    for j in 0..gc_array.len().min(10) {
                        if let Some(gc) = gc_array.get(j) {
                            let result = read_ax_selected_text_no_release(*gc);
                            if let Ok(Some(ref text)) = result {
                                if !text.trim().is_empty() {
                                    return result;
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    Ok(None)
}

unsafe fn read_ax_selected_text_no_release(element: CFTypeRef) -> Result<Option<String>, String> {
    let mut text_val: CFTypeRef = std::ptr::null();
    let a = attr("AXSelectedText");
    let err = AXUIElementCopyAttributeValue(element, attr_ref(&a), &mut text_val);

    if err != kAXErrorSuccess {
        if err == kAXErrorNoValue || err == kAXErrorAttributeUnsupported {
            return Ok(None);
        }
        return Err(format!("AXSelectedText failed: {}", err));
    }
    if text_val.is_null() {
        return Ok(None);
    }

    let cf_str = CFString::wrap_under_create_rule(text_val as *const _);
    let result = cf_str.to_string();
    Ok(if result.is_empty() { None } else { Some(result) })
}

unsafe fn get_focused_window(app: CFTypeRef) -> Result<CFTypeRef, String> {
    let mut window: CFTypeRef = std::ptr::null();
    let a = attr("AXFocusedWindow");
    let err = AXUIElementCopyAttributeValue(app, attr_ref(&a), &mut window);
    if err != kAXErrorSuccess || window.is_null() {
        return Err(format!("AXFocusedWindow failed: {}", err));
    }
    Ok(window)
}

pub fn selection_bounds_impl(pid: i32) -> Result<Option<SelectionBounds>, String> {
    unsafe {
        let app = get_app_element(pid)?;
        let focused = get_focused_element(app);
        release(app);

        let focused = focused?;

        let mut range_val: CFTypeRef = std::ptr::null();
        let a = attr("AXSelectedTextRange");
        let err = AXUIElementCopyAttributeValue(focused, attr_ref(&a), &mut range_val);

        if err != kAXErrorSuccess {
            release(focused);
            if err == kAXErrorNoValue || err == kAXErrorAttributeUnsupported {
                return Ok(None);
            }
            return Err(format!("AXSelectedTextRange failed: {}", err));
        }

        let mut bounds_val: CFTypeRef = std::ptr::null();
        let p = attr("AXBoundsForRangeParameterizedAttribute");
        let err2 = AXUIElementCopyParameterizedAttributeValue(
            focused,
            attr_ref(&p),
            range_val,
            &mut bounds_val,
        );
        release(focused);
        release(range_val);

        if err2 != kAXErrorSuccess {
            return Err(format!("AXBoundsForRange failed: {}", err2));
        }
        if bounds_val.is_null() {
            return Ok(None);
        }

        let bounds_dict = core_foundation::dictionary::CFDictionary::wrap_under_create_rule(
            bounds_val as *const _,
        );

        let x = get_dict_f64(&bounds_dict, "X").unwrap_or(0.0);
        let y = get_dict_f64(&bounds_dict, "Y").unwrap_or(0.0);
        let w = get_dict_f64(&bounds_dict, "Width").unwrap_or(0.0);
        let h = get_dict_f64(&bounds_dict, "Height").unwrap_or(0.0);

        Ok(Some(SelectionBounds { x, y, width: w, height: h }))
    }
}

fn get_dict_f64(dict: &core_foundation::dictionary::CFDictionary, key: &str) -> Option<f64> {
    use core_foundation::dictionary::CFDictionaryRef;
    use core_foundation::number::CFNumberRef;

    let k = CFString::new(key);
    let key_ref = k.as_concrete_TypeRef();

    unsafe {
        // Raw dictionary value lookup via CFDictionaryGetValueIfPresent
        extern "C" {
            fn CFDictionaryGetValueIfPresent(
                theDict: CFDictionaryRef,
                key: *const std::ffi::c_void,
                value: *mut *const std::ffi::c_void,
            ) -> u8;
            fn CFNumberGetValue(
                number: CFNumberRef,
                theType: u32,
                valuePtr: *mut std::ffi::c_void,
            ) -> u8;
        }

        let dict_ref: CFDictionaryRef = dict.as_concrete_TypeRef();
        let mut val_ptr: *const std::ffi::c_void = std::ptr::null();

        if CFDictionaryGetValueIfPresent(dict_ref, key_ref as *const _, &mut val_ptr) == 0 {
            return None;
        }
        if val_ptr.is_null() {
            return None;
        }

        let mut f: f64 = 0.0;
        #[allow(non_upper_case_globals)]
        const kCFNumberFloat64Type: u32 = 13;
        if CFNumberGetValue(val_ptr as CFNumberRef, kCFNumberFloat64Type, &mut f as *mut f64 as *mut _) != 0 {
            Some(f)
        } else {
            None
        }
    }
}

// ── Writer with 3-tier fallback ────────────────────────────────────

pub fn replace_selected_text_impl(pid: i32, text: &str) -> Result<(), String> {
    // Tier 1: AXUIElementSetAttributeValue on AXSelectedText
    if let Ok(()) = tier1_ax_set(pid, text) {
        return Ok(());
    }

    // Tier 2: NSPasteboard + Cmd+V (via osascript)
    if let Err(e) = tier2_pasteboard(text) {
        // Tier 3: Character-by-character keystroke simulation (for Terminal, password fields)
        eprintln!("[pointer] tier2 pasteboard failed ({}), falling back to tier3 keystrokes", e);
        tier3_keystrokes(text)
    } else {
        Ok(())
    }
}

fn tier1_ax_set(pid: i32, text: &str) -> Result<(), String> {
    unsafe {
        let app = get_app_element(pid)?;
        let focused = get_focused_element(app);
        release(app);

        let focused = focused?;
        let new_val = CFString::new(text);
        let a = attr("AXSelectedText");
        let err = AXUIElementSetAttributeValue(
            focused,
            attr_ref(&a),
            new_val.as_concrete_TypeRef() as CFTypeRef,
        );
        release(focused);

        if err == kAXErrorSuccess {
            Ok(())
        } else {
            Err(format!("AXSetAttribute failed: {}", err))
        }
    }
}

fn tier2_pasteboard(text: &str) -> Result<(), String> {
    // Save current clipboard content via osascript
    let save = std::process::Command::new("osascript")
        .arg("-e")
        .arg("return (the clipboard as text)")
        .output()
        .ok()
        .and_then(|o| {
            if o.status.success() {
                Some(String::from_utf8_lossy(&o.stdout).trim().to_string())
            } else {
                None
            }
        })
        .unwrap_or_default();

    // Write new text to clipboard
    let write = || -> Option<()> {
        let script = format!("set the clipboard to \"{}\"", text.replace('"', "\\\""));
        std::process::Command::new("osascript")
            .arg("-e")
            .arg(&script)
            .output()
            .ok()
            .and_then(|o| if o.status.success() { Some(()) } else { None })
    };
    write().ok_or_else(|| "failed to write to clipboard".to_string())?;

    // Small delay to let clipboard settle
    thread::sleep(Duration::from_millis(50));

    // Simulate Cmd+V
    paste_via_cg_event()?;

    // Wait for paste to complete
    thread::sleep(Duration::from_millis(100));

    // Restore original clipboard
    if !save.is_empty() {
        let restore_script = format!("set the clipboard to \"{}\"", save.replace('"', "\\\""));
        let _ = std::process::Command::new("osascript")
            .arg("-e")
            .arg(&restore_script)
            .output();
    }

    Ok(())
}

fn paste_via_cg_event() -> Result<(), String> {
    use core_graphics::event::{CGEvent, CGEventFlags};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

    let src = CGEventSource::new(CGEventSourceStateID::Private)
        .map_err(|_| "CGEventSource::new failed".to_string())?;

    let key_v: u16 = 9; // kVK_ANSI_V

    let down = CGEvent::new_keyboard_event(src.clone(), key_v, true)
        .map_err(|_| "key down event failed".to_string())?;
    down.set_flags(CGEventFlags::CGEventFlagCommand);
    down.post(core_graphics::event::CGEventTapLocation::HID);

    let up = CGEvent::new_keyboard_event(src, key_v, false)
        .map_err(|_| "key up event failed".to_string())?;
    up.set_flags(CGEventFlags::CGEventFlagCommand);
    up.post(core_graphics::event::CGEventTapLocation::HID);

    Ok(())
}

// ── Tier 3: character-by-character keystroke simulation ─────────

fn tier3_keystrokes(text: &str) -> Result<(), String> {
    use core_graphics::event::{CGEvent, CGEventFlags};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

    let src = CGEventSource::new(CGEventSourceStateID::Private)
        .map_err(|_| "CGEventSource::new failed".to_string())?;

    // First, delete the current selection with Backspace
    let key_backspace: u16 = 51; // kVK_Delete
    let down = CGEvent::new_keyboard_event(src.clone(), key_backspace, true)
        .map_err(|_| "key down failed".to_string())?;
    down.post(core_graphics::event::CGEventTapLocation::HID);
    let up = CGEvent::new_keyboard_event(src.clone(), key_backspace, false)
        .map_err(|_| "key up failed".to_string())?;
    up.post(core_graphics::event::CGEventTapLocation::HID);

    thread::sleep(Duration::from_millis(20));

    // Then type each character
    for ch in text.chars() {
        let key_code = char_to_key_code(ch);
        let shift = ch.is_uppercase() || matches!(ch, '!' | '@' | '#' | '$' | '%' | '^' | '&' | '*' | '(' | ')' | '_' | '+' | '{' | '}' | '|' | ':' | '"' | '<' | '>' | '?' | '~');

        let down = CGEvent::new_keyboard_event(src.clone(), key_code, true)
            .map_err(|_| "char key down failed".to_string())?;
        if shift {
            down.set_flags(CGEventFlags::CGEventFlagShift);
        }
        down.post(core_graphics::event::CGEventTapLocation::HID);

        let up = CGEvent::new_keyboard_event(src.clone(), key_code, false)
            .map_err(|_| "char key up failed".to_string())?;
        up.post(core_graphics::event::CGEventTapLocation::HID);

        thread::sleep(Duration::from_millis(5));
    }

    Ok(())
}

fn char_to_key_code(ch: char) -> u16 {
    match ch {
        'a' | 'A' => 0, 'b' | 'B' => 11, 'c' | 'C' => 8, 'd' | 'D' => 2,
        'e' | 'E' => 14, 'f' | 'F' => 3, 'g' | 'G' => 5, 'h' | 'H' => 4,
        'i' | 'I' => 34, 'j' | 'J' => 38, 'k' | 'K' => 40, 'l' | 'L' => 37,
        'm' | 'M' => 46, 'n' | 'N' => 45, 'o' | 'O' => 31, 'p' | 'P' => 35,
        'q' | 'Q' => 12, 'r' | 'R' => 15, 's' | 'S' => 1, 't' | 'T' => 17,
        'u' | 'U' => 32, 'v' | 'V' => 9, 'w' | 'W' => 13, 'x' | 'X' => 7,
        'y' | 'Y' => 16, 'z' | 'Z' => 6,
        '0' => 29, '1' => 18, '2' => 19, '3' => 20, '4' => 21,
        '5' => 23, '6' => 22, '7' => 26, '8' => 28, '9' => 25,
        ' ' => 49, '.' => 47, ',' => 43, '-' => 27, '=' => 24,
        '[' => 33, ']' => 30, '\\' => 42, ';' => 41, '\'' => 39,
        '/' => 44, '`' => 50, '\n' => 36, '\t' => 48,
        '!' => 18, '@' => 19, '#' => 20, '$' => 21, '%' => 23,
        '^' => 22, '&' => 26, '*' => 28, '(' => 25, ')' => 29,
        '_' => 27, '+' => 24, '{' => 33, '}' => 30, '|' => 42,
        ':' => 41, '"' => 39, '<' => 43, '>' => 47, '?' => 44, '~' => 50,
        _ => 49, // space as fallback
    }
}

// ── Permission check ───────────────────────────────────────────────

pub fn trusted_impl() -> bool {
    unsafe { AXIsProcessTrusted() }
}

// ── Role detection (Item 5: password field suppression) ────────

/// Check if the currently focused element is a secure text field (password field).
pub fn is_secure_text_field(pid: i32) -> Result<bool, String> {
    unsafe {
        let app = get_app_element(pid)?;
        let focused = get_focused_element(app);
        release(app);

        let focused = focused?;
        let mut role_val: CFTypeRef = std::ptr::null();
        let a = attr("AXRole");
        let err = AXUIElementCopyAttributeValue(focused, attr_ref(&a), &mut role_val);
        release(focused);

        if err != kAXErrorSuccess {
            return Ok(false);
        }
        if role_val.is_null() {
            return Ok(false);
        }

        let cf_str = CFString::wrap_under_create_rule(role_val as *const _);
        let role = cf_str.to_string();
        Ok(role == "AXSecureTextField")
    }
}

// ── Mouse monitoring (wiggle + right-click hold) ─────────────────

use std::sync::Mutex;

struct MouseState {
    positions: Vec<(f64, f64)>,
    max_samples: usize,
    right_down_at: Option<Instant>,
}

impl MouseState {
    fn new() -> Self {
        Self {
            positions: Vec::with_capacity(20),
            max_samples: 20,
            right_down_at: None,
        }
    }

    fn push(&mut self, x: f64, y: f64) {
        if self.positions.len() >= self.max_samples {
            self.positions.remove(0);
        }
        self.positions.push((x, y));
    }

    fn detect_wiggle(&self, min_reversals: u32, min_amplitude: f64) -> bool {
        if self.positions.len() < 5 {
            return false;
        }
        let mut reversals = 0u32;
        let mut last_dir: Option<i8> = None;
        for i in 1..self.positions.len() {
            let dx = self.positions[i].0 - self.positions[i - 1].0;
            if dx.abs() < min_amplitude {
                continue;
            }
            let dir = if dx > 0.0 { 1i8 } else { -1 };
            if let Some(ld) = last_dir {
                if dir != ld {
                    reversals += 1;
                }
            }
            last_dir = Some(dir);
        }
        reversals >= min_reversals
    }
}

extern "C" fn right_click_tap_callback(
    _proxy: CFTypeRef,
    event_type: u32,
    event: CFTypeRef,
    user_info: *mut std::ffi::c_void,
) -> CFTypeRef {
    // Must not let any Rust panic unwind across the C FFI boundary (CGEventTap callback).
    // catch_unwind ensures we abort gracefully instead of SIGABRT.
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        if user_info.is_null() {
            return;
        }
        let app_ptr = user_info as *const tauri::AppHandle;
        let etype = event_type;

        // kCGEventRightMouseDown = 3, kCGEventRightMouseUp = 4
        if etype == 3 {
            // Right mouse down — record timestamp
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            // NOTE: no trailing \0 — set_var panics if key contains null byte
            let key = "__pointer_right_down_ms";
            std::env::set_var(key, now.to_string());
        } else if etype == 4 {
            // Right mouse up — check duration
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64;
            let key = "__pointer_right_down_ms";
            if let Ok(down_str) = std::env::var(key) {
                if let Ok(down_ms) = down_str.parse::<u64>() {
                    let held = now.saturating_sub(down_ms);
                    let delay: u64 = std::env::var("__pointer_right_click_delay_ms")
                        .ok()
                        .and_then(|v| v.parse().ok())
                        .unwrap_or(250);
                    if held >= delay {
                        eprintln!("[pointer] right_click_tap: long-press detected (held={}ms, threshold={}ms)", held, delay);
                        let _ = unsafe { (*app_ptr).emit("pointer://hotkey-triggered", ()) };
                    }
                }
            }
            std::env::remove_var(key);
        }
    }));

    if result.is_err() {
        eprintln!("[pointer] right_click_tap_callback: caught panic inside event tap (suppressed to avoid SIGABRT)");
    }

    event
}

pub fn start_mouse_monitor(
    running: Arc<AtomicBool>,
    app_handle: tauri::AppHandle,
    wiggle_sensitivity: u32,
    right_click_delay_ms: u32,
) {
    eprintln!("[pointer] mouse_monitor: starting (wiggle_sensitivity={}, right_click_delay={}ms)", wiggle_sensitivity, right_click_delay_ms);

    // Try CGEventTap for right-click detection
    let app_handle_clone = app_handle.clone();
    let tap_handle = app_handle.clone();
    let right_click_running = running.clone();
    std::thread::spawn(move || {
        std::env::set_var("__pointer_right_click_delay_ms", right_click_delay_ms.to_string());

        let app_box = Box::new(app_handle_clone);
        let user_info = Box::into_raw(app_box) as *mut std::ffi::c_void;

        let tap = unsafe {
            CGEventTapCreate(
                0, // kCGHIDEventTap
                0, // kCGHeadInsertEventTap
                1, // kCGEventTapOptionListenOnly
                (1 << 3) | (1 << 4), // RightMouseDown | RightMouseUp
                Some(right_click_tap_callback),
                user_info,
            )
        };

        if tap.is_null() {
            eprintln!("[pointer] mouse_monitor: CGEventTap unavailable (no Input Monitoring permission) — right-click hold not available");
            let _ = unsafe { Box::from_raw(user_info) };
            return;
        }

        unsafe {
            let source = CFMachPortCreateRunLoopSource(std::ptr::null(), tap, 0);
            if source.is_null() {
                let _ = Box::from_raw(user_info);
                return;
            }
            CGEventTapEnable(tap, true);
            let rl = core_foundation::runloop::CFRunLoop::get_current();
            let default_mode = core_foundation::runloop::kCFRunLoopDefaultMode;
            CFRunLoopAddSource(
                rl.as_concrete_TypeRef() as CFTypeRef,
                source,
                default_mode as CFTypeRef,
            );
            core_foundation::runloop::CFRunLoop::run_current();
        }
    });

    // Wiggle detection thread
    std::thread::spawn(move || {
        let mut state = MouseState::new();

        while running.load(Ordering::SeqCst) {
            let (x, y) = crate::context::get_mouse_position();
            state.push(x, y);

            if wiggle_sensitivity > 0 && state.detect_wiggle(wiggle_sensitivity, 45.0) {
                eprintln!("[pointer] mouse_monitor: wiggle detected (threshold={})", wiggle_sensitivity);
                let _ = tap_handle.emit("pointer://hotkey-triggered", ());
                thread::sleep(Duration::from_millis(500));
                state.positions.clear();
            }

            thread::sleep(Duration::from_millis(55)); // ~18Hz
        }
    });
}

// ── Event monitoring ───────────────────────────────────────────────

fn start_event_thread(running: Arc<AtomicBool>, hotkey_cooldown: Arc<AtomicU64>, tx: mpsc::Sender<AccessibilityEvent>) {
    // Use polling as the primary approach — it always reads the current frontmost app
    // and works across app switches without re-creating observers.
    // CGEventTap would be faster but requires Input Monitoring permission.
    eprintln!("[pointer] monitoring: using polling (300ms interval)");
    poll_fallback(&running, &hotkey_cooldown, &tx);
}

fn poll_fallback(running: &AtomicBool, hotkey_cooldown: &Arc<AtomicU64>, tx: &mpsc::Sender<AccessibilityEvent>) {
    let mut last_text: Option<String> = None;
    let mut last_logged_pid = -1;
    let mut error_logged = std::collections::HashSet::new();
    let self_pid = std::process::id() as i32;
    eprintln!("[pointer] polling: self_pid={}", self_pid);

    while running.load(Ordering::SeqCst) {
        let pid = frontmost_pid_impl();
        if let Some(pid) = pid {
            if pid != last_logged_pid && pid != self_pid {
                let app_name = frontmost_app_name();
                eprintln!("[pointer] polling: frontmost pid={} app={:?}", pid, app_name);
                last_logged_pid = pid;
            }

            if pid == self_pid {
                thread::sleep(Duration::from_millis(300));
                continue;
            }

            // Skip clipboard detection if we're in cooldown period after hotkey press
            // This prevents duplicate events when hotkey-triggered Cmd+C changes clipboard
            let in_cooldown = {
                let last_hotkey = hotkey_cooldown.load(Ordering::SeqCst);
                if last_hotkey != 0 {
                    let now = std::time::SystemTime::now()
                        .duration_since(std::time::UNIX_EPOCH)
                        .unwrap_or_default()
                        .as_millis() as u64;
                    now.saturating_sub(last_hotkey) < HOTKEY_COOLDOWN_MS
                } else {
                    false
                }
            };

            // Strategy 0: Clipboard via Cmd+C — DISABLED
            // Running Cmd+C every 300ms interferes with user's clipboard and other apps.
            // Cmd+C is now only used on-demand when the user presses Option+Space.
            // if !in_cooldown {
            //     if let Some(text) = read_selected_text_via_clipboard() {
            //         let is_new = last_text.as_ref().map_or(true, |prev| prev != &text);
            //         if is_new {
            //             eprintln!("[pointer] clipboard: detected text '{}...'", &text[..text.len().min(60)]);
            //             let _ = tx.send(AccessibilityEvent::SelectionChanged { pid, text: text.clone() });
            //             last_text = Some(text);
            //             error_logged.remove(&pid);
            //             thread::sleep(Duration::from_millis(300));
            //             continue;
            //         }
            //     }
            // }

            // Strategy 1-3: AX-based (fallback for apps where Cmd+C fails)
            match selected_text_impl(pid) {
                Ok(Some(text)) => {
                    error_logged.remove(&pid);
                    let is_new = last_text.as_ref().map_or(true, |prev| prev != &text);
                    if is_new {
                        eprintln!("[pointer] AX: detected text '{}...' from pid={}",
                            &text[..text.len().min(60)], pid);
                        let _ = tx.send(AccessibilityEvent::SelectionChanged { pid, text: text.clone() });
                        last_text = Some(text);
                    }
                }
                Ok(None) => {}
                Err(e) => {
                    if error_logged.insert(pid) {
                        eprintln!("[pointer] polling: pid={} error: {}", pid, e);
                    }
                }
            }
        }
        thread::sleep(Duration::from_millis(300));
    }
}

/// Simulate Cmd+C keystroke to copy selected text to clipboard.
/// Uses raw CGEvent instead of enigo because enigo requires main thread on macOS.
pub(crate) fn simulate_copy() -> Result<(), String> {
    use core_graphics::event::{CGEvent, CGEventFlags};
    use core_graphics::event_source::{CGEventSource, CGEventSourceStateID};

    let src = CGEventSource::new(CGEventSourceStateID::Private)
        .map_err(|_| "CGEventSource::new failed".to_string())?;

    let key_c: u16 = 8; // kVK_ANSI_C

    let down = CGEvent::new_keyboard_event(src.clone(), key_c, true)
        .map_err(|_| "key down event failed".to_string())?;
    down.set_flags(CGEventFlags::CGEventFlagCommand);
    down.post(core_graphics::event::CGEventTapLocation::HID);

    let up = CGEvent::new_keyboard_event(src, key_c, false)
        .map_err(|_| "key up event failed".to_string())?;
    up.set_flags(CGEventFlags::CGEventFlagCommand);
    up.post(core_graphics::event::CGEventTapLocation::HID);

    Ok(())
}

/// Read clipboard text via arboard (direct NSPasteboard access).
pub(crate) fn get_clipboard_text() -> Option<String> {
    arboard::Clipboard::new().ok()?.get_text().ok()
}

/// Set clipboard text via arboard (direct NSPasteboard access).
pub(crate) fn set_clipboard_text(text: &str) {
    if let Ok(mut cb) = arboard::Clipboard::new() {
        let _ = cb.set_text(text.to_string());
    }
}

/// Pure: check if selected text is long enough to be meaningful
fn is_valid_selection(text: &str) -> bool {
    text.trim().len() >= 3
}

/// Pure: check if candidate text differs from current
fn is_new_text(current: &Option<String>, candidate: &str) -> bool {
    current.as_ref().map_or(true, |prev| prev != candidate)
}

/// Save clipboard → simulate Cmd+C → read clipboard → restore clipboard.
/// Returns the newly copied text if different from what was already on clipboard.
pub(crate) fn read_selected_text_via_clipboard() -> Option<String> {
    let saved = get_clipboard_text();

    if simulate_copy().is_err() {
        return None;
    }

    thread::sleep(Duration::from_millis(80));

    let after = get_clipboard_text();

    // Restore original clipboard
    if let Some(ref saved_text) = saved {
        set_clipboard_text(saved_text);
    }

    // Return new text only if it changed
    after.filter(|text| {
        is_valid_selection(text) && is_new_text(&saved, text)
    })
}

/// Get the name of the frontmost application (debugging).
pub(crate) fn frontmost_app_name() -> Option<String> {
    let out = std::process::Command::new("osascript")
        .arg("-e")
        .arg("tell application \"System Events\" to get name of first process whose frontmost is true")
        .output()
        .ok()?;
    if out.status.success() {
        parse_app_name_output(&out.stdout)
    } else {
        None
    }
}

/// Pure: parse osascript string output
fn parse_app_name_output(output: &[u8]) -> Option<String> {
    let s = String::from_utf8_lossy(output).trim().to_string();
    if s.is_empty() { None } else { Some(s) }
}

#[cfg(test)]
mod tests {
    use super::*;

    macro_rules! key_test {
        ($name:ident, $ch:expr, $expected:expr) => {
            #[test]
            fn $name() {
                assert_eq!(char_to_key_code($ch), $expected,
                    "char_to_key_code({:?}) should be {}", $ch, $expected);
            }
        };
    }

    // ── char_to_key_code: lowercase letters ──

    key_test!(char_a, 'a', 0);
    key_test!(char_b, 'b', 11);
    key_test!(char_c, 'c', 8);
    key_test!(char_d, 'd', 2);
    key_test!(char_e, 'e', 14);
    key_test!(char_f, 'f', 3);
    key_test!(char_g, 'g', 5);
    key_test!(char_h, 'h', 4);
    key_test!(char_i, 'i', 34);
    key_test!(char_j, 'j', 38);
    key_test!(char_k, 'k', 40);
    key_test!(char_l, 'l', 37);
    key_test!(char_m, 'm', 46);
    key_test!(char_n, 'n', 45);
    key_test!(char_o, 'o', 31);
    key_test!(char_p, 'p', 35);
    key_test!(char_q, 'q', 12);
    key_test!(char_r, 'r', 15);
    key_test!(char_s, 's', 1);
    key_test!(char_t, 't', 17);
    key_test!(char_u, 'u', 32);
    key_test!(char_v, 'v', 9);
    key_test!(char_w, 'w', 13);
    key_test!(char_x, 'x', 7);
    key_test!(char_y, 'y', 16);
    key_test!(char_z, 'z', 6);

    // ── char_to_key_code: digits ──

    key_test!(char_0, '0', 29);
    key_test!(char_1, '1', 18);
    key_test!(char_2, '2', 19);
    key_test!(char_3, '3', 20);
    key_test!(char_4, '4', 21);
    key_test!(char_5, '5', 23);
    key_test!(char_6, '6', 22);
    key_test!(char_7, '7', 26);
    key_test!(char_8, '8', 28);
    key_test!(char_9, '9', 25);

    // ── char_to_key_code: non-shift symbols ──

    key_test!(char_space, ' ', 49);
    key_test!(char_dot, '.', 47);
    key_test!(char_comma, ',', 43);
    key_test!(char_minus, '-', 27);
    key_test!(char_equals, '=', 24);
    key_test!(char_lbracket, '[', 33);
    key_test!(char_rbracket, ']', 30);
    key_test!(char_backslash, '\\', 42);
    key_test!(char_semicolon, ';', 41);
    key_test!(char_quote, '\'', 39);
    key_test!(char_slash, '/', 44);
    key_test!(char_backtick, '`', 50);
    key_test!(char_newline, '\n', 36);
    key_test!(char_tab, '\t', 48);

    // ── char_to_key_code: shift-symbols ──

    key_test!(char_excl, '!', 18);
    key_test!(char_at, '@', 19);
    key_test!(char_hash, '#', 20);
    key_test!(char_dollar, '$', 21);
    key_test!(char_percent, '%', 23);
    key_test!(char_caret, '^', 22);
    key_test!(char_ampersand, '&', 26);
    key_test!(char_star, '*', 28);
    key_test!(char_lparen, '(', 25);
    key_test!(char_rparen, ')', 29);
    key_test!(char_underscore, '_', 27);
    key_test!(char_plus, '+', 24);
    key_test!(char_lbrace, '{', 33);
    key_test!(char_rbrace, '}', 30);
    key_test!(char_pipe, '|', 42);
    key_test!(char_colon, ':', 41);
    key_test!(char_dquote, '"', 39);
    key_test!(char_lt, '<', 43);
    key_test!(char_gt, '>', 47);
    key_test!(char_question, '?', 44);
    key_test!(char_tilde, '~', 50);

    #[test]
    fn char_fallback_unknown() {
        assert_eq!(char_to_key_code('😀'), 49);
    }

    #[test]
    fn char_fallback_null() {
        assert_eq!(char_to_key_code('\0'), 49);
    }

    // ── is_in_cooldown tests ──

    #[test]
    fn cooldown_active_within_window() {
        assert!(is_in_cooldown(1000, 1200, 500));
    }

    #[test]
    fn cooldown_exactly_at_boundary() {
        assert!(!is_in_cooldown(1000, 1500, 500));
    }

    #[test]
    fn cooldown_expired() {
        assert!(!is_in_cooldown(1000, 2000, 500));
    }

    #[test]
    fn cooldown_never_set() {
        assert!(!is_in_cooldown(0, 1000, 500));
    }

    #[test]
    fn cooldown_clock_wrap_saturating() {
        assert!(is_in_cooldown(1000, 500, 500));
    }

    #[test]
    fn cooldown_zero_duration() {
        assert!(!is_in_cooldown(1000, 1100, 0));
        assert!(!is_in_cooldown(0, 1000, 0));
    }

    // ── is_valid_selection tests ──

    #[test]
    fn valid_selection_three_chars() {
        assert!(is_valid_selection("abc"));
    }

    #[test]
    fn valid_selection_longer() {
        assert!(is_valid_selection("hello world"));
    }

    #[test]
    fn valid_selection_too_short() {
        assert!(!is_valid_selection("ab"));
    }

    #[test]
    fn valid_selection_empty() {
        assert!(!is_valid_selection(""));
    }

    #[test]
    fn valid_selection_whitespace_only() {
        assert!(!is_valid_selection("   "));
    }

    #[test]
    fn valid_selection_trimmed_short() {
        assert!(!is_valid_selection("  a  "));
    }

    #[test]
    fn valid_selection_single_char() {
        assert!(!is_valid_selection("x"));
    }

    #[test]
    fn valid_selection_two_chars() {
        assert!(!is_valid_selection("xy"));
    }

    // ── is_new_text tests ──

    #[test]
    fn new_text_no_previous() {
        assert!(is_new_text(&None, "hello"));
    }

    #[test]
    fn new_text_different() {
        assert!(is_new_text(&Some("hello".into()), "world"));
    }

    #[test]
    fn new_text_same() {
        assert!(!is_new_text(&Some("hello".into()), "hello"));
    }

    #[test]
    fn new_text_empty_vs_none() {
        assert!(is_new_text(&Some("".into()), "hello"));
    }

    #[test]
    fn new_text_empty_same() {
        assert!(!is_new_text(&Some("".into()), ""));
    }

    // ── parse_pid_output tests ──

    #[test]
    fn parse_pid_valid_with_newline() {
        assert_eq!(parse_pid_output(b"12345\n"), Some(12345));
    }

    #[test]
    fn parse_pid_trimmed_whitespace() {
        assert_eq!(parse_pid_output(b"  12345  \n"), Some(12345));
    }

    #[test]
    fn parse_pid_empty_bytes() {
        assert_eq!(parse_pid_output(b""), None);
    }

    #[test]
    fn parse_pid_invalid_text() {
        assert_eq!(parse_pid_output(b"not_a_number\n"), None);
    }

    #[test]
    fn parse_pid_newline_only() {
        assert_eq!(parse_pid_output(b"\n"), None);
    }

    #[test]
    fn parse_pid_overflow_value() {
        assert_eq!(parse_pid_output(b"999999999999\n"), None);
    }

    #[test]
    fn parse_pid_with_trailing_text() {
        assert_eq!(parse_pid_output(b"12345extra"), None);
    }

    // ── parse_app_name_output tests ──

    #[test]
    fn parse_app_name_simple() {
        assert_eq!(parse_app_name_output(b"Terminal\n"), Some("Terminal".into()));
    }

    #[test]
    fn parse_app_name_with_spaces() {
        assert_eq!(parse_app_name_output(b"Google Chrome\n"), Some("Google Chrome".into()));
    }

    #[test]
    fn parse_app_name_empty() {
        assert_eq!(parse_app_name_output(b""), None);
    }

    #[test]
    fn parse_app_name_whitespace_only() {
        assert_eq!(parse_app_name_output(b"   \n"), None);
    }
}
