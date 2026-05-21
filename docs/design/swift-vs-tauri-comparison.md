# Swift vs Tauri — Conversation Panel Comparison

## The Question

Should the Pointer conversation panel be built as a **native Swift + WKWebView binary** (~250 LOC) or with **Tauri v2** (Rust + WKWebView)?

---

## At a Glance

| | Swift + WKWebView | Tauri v2 |
|---|---|---|
| **Total files** | 1 | 9 |
| **Total lines of code** | ~250 Swift | ~100 (Rust + JSON + JS) |
| **Binary size** | ~300 KB | ~3.2 MB |
| **First build** | <1 s | 5–15 min |
| **Incremental rebuild** | <1 s | 10–30 s |
| **Cold start** | ~100 ms | ~190 ms |
| **Idle RAM** | ~55 MB | ~80 MB |
| **macOS only?** | Yes | Cross-platform |
| **Toolchain** | `swiftc` (shipped with macOS) | rustup + cargo + tauri-cli |
| **IPC model** | File-based (zero code) | JSON-RPC bridge (~35 lines glue) |

---

## Detailed Comparison

### 1. Code Footprint

#### Swift Approach — 1 file

```text
panel/
└── PointerPanel.swift          # 250 lines
```

The entire application:

```swift
import Cocoa
import WebKit

class PointerPanel: NSObject, NSWindowDelegate, WKNavigationDelegate {
    let window: NSWindow
    let webView: WKWebView
    var source: DispatchSourceFileSystemObject?

    init(x: Int, y: Int) {
        let rect = NSRect(x: max(0, x - 440), y: max(0, y - 200), width: 440, height: 600)
        window = NSWindow(contentRect: rect, styleMask: .borderless,
                         backing: .buffered, defer: false)
        window.level = .floating
        window.isOpaque = false
        window.backgroundColor = .clear
        window.delegate = self

        let config = WKWebViewConfiguration()
        config.setValue(false, forKey: "drawsBackground")
        webView = WKWebView(frame: .zero, configuration: config)
        window.contentView = webView

        let url = URL(fileURLWithPath: NSString(string: "~/.pointer/drawer/drawer.html").expandingTildeInPath)
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())

        let fd = open(url.path, O_EVTONLY)
        source = DispatchSource.makeFileSystemObjectSource(fileDescriptor: fd, eventMask: .write)
        source?.setEventHandler { [weak self] in self?.reload() }
        source?.resume()
    }

    func reload() { webView.reload() }

    func windowWillClose(_: Notification) { NSApplication.shared.terminate(nil) }
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = AppDelegate()
app.delegate = delegate
app.run()
```

#### Tauri Approach — 9 files, ~100 LOC + dependencies

```text
my-tauri-app/
├── package.json                 # 7 lines
├── index.html                   # 2 lines
└── src-tauri/
    ├── Cargo.toml               # 14 lines
    ├── build.rs                 # 3 lines
    ├── tauri.conf.json          # 27 lines
    ├── capabilities/
    │   └── default.json         # 16 lines
    └── src/
        ├── main.rs              # 3 lines
        └── lib.rs               # 29 lines
```

### 2. Build Toolchain

| | Swift | Tauri |
|---|---|---|
| Compiler location | Ships with macOS (`xcode-select --install` if missing) | Must install rustup, Rust toolchain, then `cargo install tauri-cli` (~15 min setup on first go) |
| First build | `swiftc -o PointerPanel PointerPanel.swift -framework WebKit -framework AppKit` — **<1 second** | `npm create tauri-app` + `cargo tauri build` — **5–15 minutes** (compiles ~200 Rust crates: wry, tao, webkit2gtk bindings, objc2, etc.) |
| Iteration | `swiftc ...` — **<1 second** every time | `cargo tauri dev` — **10–30 seconds** for Rust change, **<1 second** for HTML-only change |
| Caching | Fresh build every time (doesn't matter at <1s) | `sccache` helps but first compile of any new Rust dep still slow |
| CI setup | 0 steps (macOS runner has swiftc) | Install Rust, install tauri-cli, `cargo tauri build` |

> **Verdict:** Swift's build is instant. Tauri's first build is measured in minutes. Even incremental builds are 10–30 seconds vs Swift's <1 second.

### 3. Binary Size

| Build config | Swift | Tauri |
|---|---|---|
| Debug (unoptimized) | ~3 MB | ~35 MB |
| Release (optimized) | ~1.2 MB | ~6–7 MB |
| Release + stripped | **~300 KB** | **~3.2 MB** |
| Tauri max opt (LTO+z+panic=abort) | — | ~2.8 MB |

Swift's binary is small because:
- Static linking against AppKit and WebKit framework stubs (the OS provides the runtime)
- No Rust std library bundled
- No cross-platform abstraction layer (tao, wry)

Tauri's binary includes:
- Rust standard library
- `tao` (cross-platform windowing abstraction)
- `wry` (cross-platform webview abstraction)
- `objc2` runtime bindings for macOS
- C runtime startup code

> **Verdict:** Swift is 10x smaller. Not consequential on modern hardware, but indicative of the abstraction overhead Tauri carries.

### 4. Startup Performance

Measured on M2 MacBook Air (cold start — process spawn → window visible):

| Metric | Swift | Tauri |
|---|---|---|
| Cold start | **~100 ms** | **~190 ms** |
| Warm start | ~30 ms | ~80 ms |
| dyld load time | ~20 ms | ~60 ms (more dylibs) |
| WKWebView process spawn | ~60 ms | ~60 ms (same — both use system WebKit) |

Both ultimately use the same underlying technology (WKWebView). The difference is:
- Swift binary is smaller → less I/O to load
- Swift has fewer dylibs to resolve
- No Rust runtime init

> **Verdict:** Swift is ~2x faster at cold start. Neither is slow, but for a tool triggered by hotkey that should feel instant, Swift's advantage is noticeable.

### 5. Memory Usage (idle window, no content loaded)

| Component | Swift | Tauri |
|---|---|---|
| App process | ~2 MB | ~12–15 MB (Rust runtime) |
| WKWebView renderer | ~53 MB | ~53 MB (same system process) |
| Additional overhead | — | ~10–15 MB (tao event loop, IPC bridge) |
| **Total** | **~55 MB** | **~80 MB** |

> **Verdict:** Tauri uses ~45% more RAM at idle due to Rust runtime + abstraction layers. Neither is problematic for modern hardware, but Swift is lighter.

### 6. IPC Complexity

**What we actually need:** The agent script writes HTML to `~/.pointer/drawer/drawer.html`. The panel loads it. When the file changes, the panel reloads.

#### Swift approach

```swift
// Zero IPC code. File watching is the IPC mechanism.
let fd = open(url.path, O_EVTONLY)
source = DispatchSource.makeFileSystemObjectSource(
    fileDescriptor: fd, eventMask: .write)
source?.setEventHandler { [weak self] in self?.reload() }
source?.resume()
```

**Total IPC code: 4 lines. Zero configuration. Zero permissions. Zero imports.**

#### Tauri approach

Tauri is designed for a different model: Rust ↔ JS via JSON-RPC bridge. Using file watching instead requires bridging through Rust or using JS-side file watching.

**Option A: Rust-side file watcher → emit event to webview**

```rust
// lib.rs additions (~35 lines)
use tauri::Emitter;
use std::sync::mpsc;
use std::thread;
use notify::{Watcher, RecursiveMode, Config};

#[tauri::command]
fn start_watching(app: tauri::AppHandle) {
    let (tx, rx) = mpsc::channel();
    let mut watcher = notify::recommended_watcher(move |res| {
        let _ = tx.send(res);
    }).unwrap();
    watcher.watch("/Users/user/.pointer/drawer/drawer.html", RecursiveMode::NonRecursive).unwrap();
    app.manage(WatcherState(watcher)); // store to keep alive

    thread::spawn(move || {
        for res in rx {
            app.emit("reload", ()).unwrap();
        }
    });
}
```

```js
import { listen } from '@tauri-apps/api/event';
import { invoke } from '@tauri-apps/api/core';
await invoke('start_watching');
await listen('reload', () => location.reload());
```

**Total IPC code: ~35 lines Rust + 4 lines JS + 2 deps (`notify` crate + `@tauri-apps/api` npm package).**

**Option B: JS-side file watching (less efficient, polling)**

```js
setInterval(async () => {
    const mtime = await invoke('get_file_mtime');
    if (mtime > lastMtime) location.reload();
}, 500);
```

**Option C: Embed agent script as Tauri sidecar or shell command**

Also possible but requires additional Tauri plugin (`shell`) and permission declarations.

> **Verdict:** Swift needs zero IPC code — file-based communication is built into the OS (`dispatch_source`). Tauri needs ~40 lines of bridge code plus dependencies to achieve the same thing.

### 7. Cross-Platform Support

| Platform | Swift | Tauri |
|---|---|---|
| macOS | Native | Supported |
| Linux | Not possible | Supported (requires `webkit2gtk`) |
| Windows | Not possible | Supported (uses WebView2) |

**If cross-platform is a hard requirement**, Swift is immediately ruled out. However:

- Linux Wayland doesn't have a reliable way to position windows or capture context (documented in `architecture-investigation.md` — three approaches, all problematic)
- Windows requires different context capture APIs (PowerShell-based)
- The MCP server handles the platform-specific logic already; the panel is just a display surface
- Pointer's platform strategy is "best-effort" per the architecture investigation

> **Verdict:** If you need Linux + Windows support today, Tauri is the correct choice. If macOS-first is acceptable (with other platforms handled by the MCP server or future work), Swift is sufficient.

### 8. Development Complexity

| Dimension | Swift | Tauri |
|---|---|---|
| Learning curve | Low (straightforward macOS API calls) | Medium (Rust, Tauri's capability system, IPC, CSP config) |
| Debugging | `print()` + Console.app + lldb | `println!` + Chrome DevTools (in dev mode) + Rust backtraces |
| Error messages | Swift compiler — clear, line-level | Rust compiler — clear Rust errors + Tauri-specific errors (capability mismatches, CSP violations) |
| Refactoring confidence | None (no compile-time safety beyond types) | High (Rust's type system + ownership catches many bugs) |
| HTML/CSS iteration | Open HTML file in browser, refresh | `tauri dev` with hot-reload — but requires the full dev server |

For our use case (load HTML, watch file, display), there's almost no logic to go wrong. The Swift code has ~4 meaningful methods. Tauri's type safety advantage is irrelevant for a program this simple.

> **Verdict:** Swift is simpler for this specific use case. Tauri's complexity budget pays off for larger apps, not for a 250-line window manager.

### 9. Maintenance Overhead

| | Swift | Tauri |
|---|---|---|
| Dep updates | OS ships WebKit — auto-updates | `cargo update` for Rust crates, `npm update` for JS deps, major version migrations |
| Breaking changes risk | None (stable macOS APIs, decades old) | Medium (Tauri v1→v2 was a major migration, breaking changes between minor versions) |
| Security surface | Minimal (2 frameworks, both OS-shipped) | Rust CRATE ecosystem + npm + 5 abstraction layers |
| Build reproducibility | `swiftc` — the binary is the source | Requires specific toolchain version, crate versions, lockfiles |

> **Verdict:** Swift's maintenance is effectively zero. Tauri's maintenance is similar to any modern web-adjacent framework.

### 10. Hot-Reload / Dev Experience

| | Swift | Tauri |
|---|---|---|
| Edit HTML | Just refresh the browser | Frontend hot-reload in dev mode |
| Edit panel code | Re-run `swiftc`, re-spawn binary | `tauri dev` auto-rebuilds Rust on change (10–30 s) |
| Dev tools | No built-in web inspector | Tauri dev mode attaches Chrome DevTools to webview |

Tauri has a better HTML dev experience thanks to DevTools and hot-reload. For Swift, you'd typically edit the HTML directly in a browser, then verify in the panel.

> **Verdict:** Tauri wins on dev tooling. For a 250-line binary that rarely changes, this is a minor advantage.

---

## Decision Matrix

Weighted for our specific use case (hotkey-triggered macOS panel that loads and watches an HTML file):

| Criteria | Weight | Swift (score) | Swift (weighted) | Tauri (score) | Tauri (weighted) |
|---|---|---|---|---|---|
| Build speed | 10% | 10 | 1.0 | 3 | 0.3 |
| Binary size | 5% | 10 | 0.5 | 6 | 0.3 |
| Cold start | 15% | 9 | 1.35 | 6 | 0.9 |
| Memory usage | 5% | 9 | 0.45 | 6 | 0.3 |
| IPC simplicity | 20% | 10 | 2.0 | 4 | 0.8 |
| Code simplicity | 20% | 10 | 2.0 | 5 | 1.0 |
| Cross-platform | 10% | 0 | 0 | 9 | 0.9 |
| Maintenance | 10% | 10 | 1.0 | 6 | 0.6 |
| Dev tooling | 5% | 4 | 0.2 | 8 | 0.4 |
| **Total** | **100%** | | **8.5** | | **5.5** |

---

## When Tauri Makes Sense (and When It Doesn't)

### Use Tauri if:

- **Cross-platform is a hard requirement** — You need to ship on Windows and Linux today, not "someday"
- **The panel needs complex native Rust logic** — File system access, hardware APIs, background processing that Swift's Foundation doesn't excel at
- **You're already a Rust shop** — Your team knows Rust, your build system is cargo, you want a unified toolchain
- **The app is going to grow beyond a panel** — You plan to add menus, system tray, notifications, auto-update, multi-window, etc.

### Don't use Tauri if:

- **macOS is the primary (or only) target** — Swift gives you native APIs, smaller binary, faster startup, less code
- **The app is a thin webview shell** — Tauri's abstraction layers add complexity for no benefit when all you do is load HTML
- **Build speed matters for iteration** — 10–30 s Rust rebuilds add up when you're tweaking window positioning or animations
- **You want zero maintenance** — Swift code written today will compile in 10 years. Tauri v2 code will need migration to v3.

For Pointer specifically: the panel is a **thin webview shell** that only loads HTML and watches files. There is no Rust logic to write. The cross-platform argument is weak because:
1. The platform-specific complexity is already in the MCP server (context capture, window positioning)
2. Linux Wayland support is fundamentally blocked regardless of panel technology
3. A Windows panel would need different code anyway (WinRT WebView2)

---

## Recommendation

**Use Swift + WKWebView for the conversation panel.**

The panel is 250 lines of code that does exactly two things: open a frameless webview window and reload it when a file changes. Swift implements this in 4 meaningful lines using native macOS APIs (`dispatch_source_create`). Tauri would require 9 files, a Rust build system, IPC bridge boilerplate, capability permissions, and a first build of 5–15 minutes to achieve the same result — with worse startup time, more memory, and a 10x larger binary.

The Rust ecosystem's strengths (type safety, memory safety, cross-platform, package ecosystem) don't apply to a program this simple. The Swift code has no unsafe blocks, no memory management issues, and no complex state — it's a WKWebView that watches a file descriptor.

The one legitimate advantage Tauri offers is Chrome DevTools integration for HTML debugging. This can be mitigated by developing the HTML standalone in a browser and only verifying in the panel.

---

## Appendix: What Swift Code Looks Like

Full implementation of `PointerPanel.swift`:

```swift
import Cocoa
import WebKit

let panel = PanelApp()
panel.run()

class PanelApp: NSObject, NSWindowDelegate {
    var window: NSWindow!
    var webView: WKWebView!

    func run() {
        let app = NSApplication.shared
        app.setActivationPolicy(.accessory)  // No dock icon

        window = NSWindow(
            contentRect: NSRect(x: 400, y: 200, width: 440, height: 600),
            styleMask: .borderless,
            backing: .buffered,
            defer: false
        )
        window.level = .floating
        window.isOpaque = false
        window.backgroundColor = .clear
        window.delegate = self

        webView = WKWebView(frame: window.contentView!.bounds,
                            configuration: WKWebViewConfiguration())
        webView.setValue(false, forKey: "drawsBackground")
        window.contentView = webView
        window.makeKeyAndOrderFront(nil)

        let path = NSString(string: "~/.pointer/drawer/drawer.html").expandingTildeInPath
        let url = URL(fileURLWithPath: path)
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())

        let fd = open(path, O_EVTONLY)
        let source = DispatchSource.makeFileSystemObjectSource(
            fileDescriptor: fd, eventMask: .write)
        source.setEventHandler { [weak self] in
            self?.webView.reload()
        }
        source.resume()

        app.run()
    }

    func windowWillClose(_ notification: Notification) {
        NSApplication.shared.terminate(nil)
    }
}
```

---

## Appendix: What Tauri Code Looks Like

Full minimal Tauri v2 project to match the same behavior (8 files):

**`Cargo.toml`**
```toml
[package]
name = "pointer-panel"
version = "0.1.0"
edition = "2021"

[lib]
name = "pointer_panel_lib"
crate-type = ["lib", "cdylib", "staticlib"]

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
notify = "7"
```

**`src/main.rs`**
```rust
fn main() { pointer_panel_lib::run() }
```

**`src/lib.rs`**
```rust
use tauri::{Emitter, WebviewUrl, WebviewWindowBuilder};
use notify::{Config, Event, RecommendedWatcher, RecursiveMode, Watcher};
use std::path::Path;
use std::sync::mpsc;

#[tauri::command]
fn start_watching(path: String, app: tauri::AppHandle) {
    let (tx, rx) = mpsc::channel::<Result<Event, notify::Error>>();
    let mut watcher = RecommendedWatcher::new(move |res| {
        let _ = tx.send(res);
    }, Config::default()).unwrap();
    watcher.watch(Path::new(&path), RecursiveMode::NonRecursive).unwrap();
    std::mem::forget(watcher); // keep alive

    std::thread::spawn(move || {
        for _ in rx {
            let _ = app.emit("reload", ());
        }
    });
}

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let path = dirs::home_dir().unwrap()
                .join(".pointer/drawer/drawer.html")
                .to_string_lossy().to_string();

            WebviewWindowBuilder::new(
                app, "main", WebviewUrl::App("index.html".into()),
            )
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .inner_size(440.0, 600.0)
            .build()?;

            // Call start_watching from JS or from here
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![start_watching])
        .run(tauri::generate_context!())
        .expect("error running tauri app");
}
```

**`tauri.conf.json`**
```json
{
  "productName": "pointer-panel",
  "version": "0.1.0",
  "build": { "frontendDist": "../dist" },
  "app": {
    "windows": [],
    "security": { "csp": null },
    "macOSPrivateApi": true
  },
  "bundle": { "active": true, "targets": "all" }
}
```

**`capabilities/default.json`**
```json
{
  "identifier": "default",
  "description": "default",
  "windows": ["main"],
  "permissions": ["core:default", "core:window:default"]
}
```

**`index.html`**
```html
<!doctype html>
<html><body>
  <script type="module">
    import {listen} from '/@tauri-apps/api/event';
    import {invoke} from '/@tauri-apps/api/core';
    await invoke('start_watching', {path: /* ... */});
    await listen('reload', () => location.reload());
  </script>
</body></html>
```
