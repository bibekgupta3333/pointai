use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::Arc;
use std::thread;
use std::time::Duration;

use core_foundation::base::{CFTypeRef, TCFType, CFIndex};
use core_foundation::runloop::CFRunLoop;
use core_foundation::string::CFString;

use super::{AccessibilityEvent, AccessibilityProvider, SelectionBounds};

#[derive(Default)]
pub struct MacAccessibilityProvider {
    running: Arc<AtomicBool>,
}

impl MacAccessibilityProvider {
    pub fn new() -> Self {
        Self {
            running: Arc::new(AtomicBool::new(false)),
        }
    }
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

        thread::spawn(move || {
            start_event_thread(running, tx);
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

fn frontmost_pid_impl() -> Option<i32> {
    let out = std::process::Command::new("osascript")
        .arg("-e")
        .arg("tell application \"System Events\" to get unix id of first process whose frontmost is true")
        .output()
        .ok()?;

    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
    s.parse().ok()
}

// ── Reader ─────────────────────────────────────────────────────────

pub fn selected_text_impl(pid: i32) -> Result<Option<String>, String> {
    unsafe {
        let app = get_app_element(pid)?;
        let focused = get_focused_element(app);
        release(app);

        let focused = focused?;
        let mut text_val: CFTypeRef = std::ptr::null();
        let a = attr("AXSelectedText");
        let err = AXUIElementCopyAttributeValue(focused, attr_ref(&a), &mut text_val);
        release(focused);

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
        _ => return 49, // space as fallback — silently skip unknown glyphs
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

// ── Event monitoring ───────────────────────────────────────────────

fn start_event_thread(running: Arc<AtomicBool>, tx: mpsc::Sender<AccessibilityEvent>) {
    // Try AXObserver first (native selection change notifications)
    if let Ok(()) = start_ax_observer(&running, &tx) {
        return;
    }
    // Fallback to CGEventTap
    if let Ok(()) = start_event_tap(&running, &tx) {
        return;
    }
    // Fallback to polling
    poll_fallback(&running, &tx);
}

extern "C" fn event_tap_callback(
    _proxy: CFTypeRef,
    _event_type: u32,
    event: CFTypeRef,
    user_info: *mut std::ffi::c_void,
) -> CFTypeRef {
    if user_info.is_null() {
        return event;
    }
    let tx_ptr = user_info as *const mpsc::Sender<AccessibilityEvent>;
    let _ = unsafe { (*tx_ptr).send(AccessibilityEvent::MouseUp { x: 0.0, y: 0.0 }) };
    event
}

fn start_event_tap(_running: &AtomicBool, tx: &mpsc::Sender<AccessibilityEvent>) -> Result<(), String> {
    let tx_box = Box::new(tx.clone());
    let user_info = Box::into_raw(tx_box) as *mut std::ffi::c_void;

    let tap = unsafe {
        CGEventTapCreate(
            0, // kCGHIDEventTap
            0, // kCGHeadInsertEventTap
            1, // kCGEventTapOptionListenOnly
            1 << 5, // LeftMouseUp event mask
            Some(event_tap_callback),
            user_info,
        )
    };

    if tap.is_null() {
        // cleanup
        let _ = unsafe { Box::from_raw(user_info) };
        return Err("CGEventTapCreate returned null".into());
    }

    unsafe {
        let source = CFMachPortCreateRunLoopSource(
            std::ptr::null(),
            tap,
            0,
        );
        if source.is_null() {
            return Err("CFMachPortCreateRunLoopSource failed".into());
        }

        CGEventTapEnable(tap, true);

        let rl = CFRunLoop::get_current();
        let default_mode = core_foundation::runloop::kCFRunLoopDefaultMode;
        CFRunLoopAddSource(
            rl.as_concrete_TypeRef() as CFTypeRef,
            source,
            default_mode as CFTypeRef,
        );

        // Run loop blocks this thread
        CFRunLoop::run_current();
    }

    Ok(())
}

// ── AXObserver (Item 4: native selection change monitoring) ────

type CFStringRef = CFTypeRef;

extern "C" fn ax_observer_callback(
    _observer: *mut std::ffi::c_void,
    _element: CFTypeRef,
    _notification: CFStringRef,
    user_info: *mut std::ffi::c_void,
) {
    if user_info.is_null() {
        return;
    }
    let tx_ptr = user_info as *const mpsc::Sender<AccessibilityEvent>;
    let pid = frontmost_pid_impl().unwrap_or(0);
    if pid > 0 {
        if let Ok(Some(text)) = selected_text_impl(pid) {
            let _ = unsafe { (*tx_ptr).send(AccessibilityEvent::SelectionChanged { pid, text }) };
        }
    }
}

fn start_ax_observer(_running: &AtomicBool, tx: &mpsc::Sender<AccessibilityEvent>) -> Result<(), String> {
    let pid = match frontmost_pid_impl() {
        Some(p) => p,
        None => return Err("no frontmost app".into()),
    };

    let tx_box = Box::new(tx.clone());
    let user_info = Box::into_raw(tx_box) as *mut std::ffi::c_void;

    unsafe {
        let mut observer: *mut std::ffi::c_void = std::ptr::null_mut();
        let err = AXObserverCreate(
            pid,
            Some(ax_observer_callback),
            &mut observer,
        );

        if err != kAXErrorSuccess || observer.is_null() {
            let _ = Box::from_raw(user_info);
            return Err(format!("AXObserverCreate failed: {}", err));
        }

        let app = AXUIElementCreateApplication(pid);
        if app.is_null() {
            let _ = Box::from_raw(user_info);
            return Err("AXUIElementCreateApplication returned null".into());
        }

        let notif = CFString::new("AXSelectedTextChanged");
        let notif_ref = notif.as_concrete_TypeRef() as CFTypeRef;

        let add_err = AXObserverAddNotification(
            observer,
            app,
            notif_ref,
            user_info,
        );

        release(app);

        if add_err != kAXErrorSuccess {
            let _ = Box::from_raw(user_info);
            return Err(format!("AXObserverAddNotification failed: {}", add_err));
        }

        let source = AXObserverGetRunLoopSource(observer);
        if source.is_null() {
            let _ = Box::from_raw(user_info);
            return Err("AXObserverGetRunLoopSource returned null".into());
        }

        let rl = CFRunLoop::get_current();
        let default_mode = core_foundation::runloop::kCFRunLoopDefaultMode;
        CFRunLoopAddSource(
            rl.as_concrete_TypeRef() as CFTypeRef,
            source,
            default_mode as CFTypeRef,
        );

        // Run loop blocks this thread
        CFRunLoop::run_current();
    }

    Ok(())
}

fn poll_fallback(running: &AtomicBool, tx: &mpsc::Sender<AccessibilityEvent>) {
    let mut last_text: Option<String> = None;

    while running.load(Ordering::SeqCst) {
        let pid = frontmost_pid_impl();
        if let Some(pid) = pid {
            if let Ok(Some(text)) = selected_text_impl(pid) {
                let is_new = match &last_text {
                    Some(prev) => prev != &text,
                    None => true,
                };
                if is_new {
                    let _ = tx.send(AccessibilityEvent::SelectionChanged {
                        pid,
                        text: text.clone(),
                    });
                    last_text = Some(text);
                }
            }
        }
        thread::sleep(Duration::from_millis(300));
    }
}
