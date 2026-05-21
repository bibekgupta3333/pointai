# Low-Level Design — Pointer Agent

## Current Pain Points

| Problem | Why it hurts |
|---------|-------------|
| Chrome-based panel | 150MB+ browser for a 200-line HTML file. JXA window manipulation is fragile, window name lookups fail, position control is unreliable |
| Automator Services for hotkeys | Legacy macOS tech. Slow to register, hard to debug, plist XML is verbose |
| JXA via osascript stdin | Stringly-typed, no error stack traces, `spawnSync` timeout = silent failure, debugging requires `console.log` injected into AppleScript |
| Static HTML reload | Have to rewrite file + run JXA to refresh Chrome tab. Screen flashes on each update |

## Target Architecture

```
┌──────────────────────────────────────────────────────────────┐
│                      Pointer Agent                            │
│                                                               │
│  ┌─────────────┐   ┌────────────────┐   ┌─────────────────┐  │
│  │ skhd        │──▶│ Desktop Service │──▶│ Panel (Swift)   │  │
│  │ (hotkey     │   │ (Node.js       │   │ (WKWebView      │  │
│  │  daemon)    │   │  MCP server)   │   │  frameless)     │  │
│  │             │   │                │   │                 │  │
│  │ Config:     │   │ Tools: 10      │   │ Watches:        │  │
│  │ .skhdrc     │   │ Run: spawnSync │   │ ~/.pointer/     │  │
│  │             │   │                │   │   drawer/*.html │  │
│  └─────────────┘   └───────┬────────┘   └────────┬────────┘  │
│                            │                      │          │
│                            │  ┌────────────────┐  │          │
│                            └──▶ AI Provider    ◀──┘          │
│                               │ (opencode/     │             │
│                               │  Claude Code/  │             │
│                               │  Codex)        │             │
│                               └────────────────┘             │
└──────────────────────────────────────────────────────────────┘

File-based IPC: Node writes HTML → panel picks up changes via dispatch_source_create
No sockets, no HTTP servers, no daemons
```

## Component Design

### 1. Conversation Panel — Swift + WKWebView

**File:** `panel/PointerPanel.swift` (~250 lines)

Replaces the Chrome-based drawer with a native macOS window.

```
┌──────────────────────────────┐
│  WKWebView (frameless)       │
│                              │
│  load file://~/.pointer/     │
│    drawer/drawer.html        │
│                              │
│  dispatch_source_create      │
│  watches drawer.html         │
│  → auto-reload on change     │
│                              │
│  Cmd+W → close window        │
│  → exit(0)                   │
└──────────────────────────────┘
```

Key design decisions:

- **No Dock icon** — `NSApplication.shared.setActivationPolicy(.accessory)` so it doesn't clutter the Dock
- **Frameless + always-on-top** — `NSWindowStyleMask.borderless`, `level = .floating` so it stays above other windows
- **File watching** — `dispatch_source_create(DISPATCH_SOURCE_TYPE_VFS, ...)` monitors `drawer.html` for writes, auto-reloads without flashing
- **Process lifecycle** — spawned by the hotkey service script, dies when window closes ("DIE" model). No daemon, no persistence
- **Position** — accepts x,y as CLI args: `PointerPanel --x 842 --y 533`

```swift
// Pseudocode — actual implementation ~250 lines
class PointerPanel: NSObject, NSWindowDelegate {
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
        webView = WKWebView(frame: rect, configuration: config)
        window.contentView = webView

        loadFile()
        watchFile()
    }

    func loadFile() {
        let url = URL(fileURLWithPath: "\(NSHomeDirectory())/.pointer/drawer/drawer.html")
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    func watchFile() {
        let fd = open(filePath, O_EVTONLY)
        source = DispatchSource.makeFileSystemObjectSource(
            fileDescriptor: fd, eventMask: .write)
        source?.setEventHandler { [weak self] in self?.loadFile() }
        source?.resume()
    }
}
```

**Build:** Pre-compiled binary checked into `panel/PointerPanel`. Built once via `swiftc -o panel/PointerPanel panel/PointerPanel.swift -framework WebKit -framework AppKit`.

**Size:** ~300KB. Cold start: ~100ms.

### 2. Hotkey Daemon — skhd

**File:** `config/skhdrc`

Replace Automator `.workflow` bundles with a 50-line config file.

```
# ~/.config/skhd/skhdrc

# Pointer Drawer — selected text
alt - shift - d : pointer-drawer --text

# Pointer Drawer — region capture
alt - shift - r : pointer-drawer --region

# Pointer Drawer — replay last
alt - shift - l : pointer-drawer --replay
```

**Why skhd:**
- ~100KB binary, zero runtime dependencies
- Hotloads config — edit and save, no restart
- Uses macOS Core Graphics Event Tap (same as Automator but faster)
- Single C binary, no Electron, no Node
- Install: `brew install koekeishiya/formulae/skhd`

| Feature | Automator Services | skhd |
|---------|-------------------|------|
| Binary size | Part of macOS (~50MB) | ~100KB |
| Config format | XML plist | 1-line text file |
| Hot-reload | No (re-login) | Yes (SIGHUP) |
| Latency | ~200ms | ~5ms |
| Debugging | Console.app spelunking | `skhd --verbose` |

**Migration:** Both systems can coexist. Automator stays as the zero-dependency install (works out of the box). skhd is the power-user upgrade path. The `scripts/install-hotkeys.sh` script can detect skhd and use it, or fall back to Automator.

### 3. Desktop Service — Node.js MCP (Stays)

Minimal changes to the existing `mcp/desktop/index.js`.

**Change:** `press_keys` now handles both printable and special keys (already fixed in previous session).

**Change:** Capture context returns early if Accessibility permissions aren't granted — `scripts/check-permissions.sh` for pre-flight check.

**No other changes.** The MCP protocol, tool definitions, and tool handlers remain stable.

### 4. Agent Script — pointer-drawer.js (Updated)

```
showProcessing(x, y)  ───▶  panel/PointerPanel --x 842 --y 533

Spawns PointerPanel (not Chrome), panel opens in ~100ms
with orange pulsing border + spinner (HTML file watched live)

opencodeQuery(query)  ───▶  spawn opencode, wait for result

updateDrawer(html)    ───▶  overwrite drawer.html
                            → dispatch_source fires
                            → panel reloads automatically
                            → green border + flash animation

beep 3                ───▶  osascript -e "beep 3"
```

**Key difference:** Instead of `openDrawer()` (writes HTML + JXA to open Chrome), we now:
1. `showProcessing()` → spawn `PointerPanel --x 842 --y 533`
2. `updateDrawer()` → just overwrite `drawer.html`, panel picks it up

No JXA for window management anymore. No Chrome dependency. No JXA fallback.

### 5. IPC Data Flow

```
panel/watch.ts   (dispatch_source)                                                    
     ▲                                                                                
     │  file write                                                                   
     │                                                                                
┌────┴──────────────────────────────────────────────────┐                            
│  ~/.pointer/drawer/                                    │                            
│  ├── drawer.html        ← Node.js writes this          │                            
│  └── input.json         ← Panel writes this (optional) │                            
└────────────────────────────────────────────────────────┘                            
     ▲                                                                                
     │  file write         ┌──────────────────────┐                                  
     └─────────────────────│ pointer-drawer.js     │                                  
                           │ (Node.js agent script)│                                  
                           └──────────────────────┘                                  
```

**Drawer → Agent (optional follow-up):**
For follow-up questions, the panel watches for an `input.json` file. When the user types in an input field in the HTML and hits submit, the panel writes `{ query: "..." }` to `input.json`. The agent script picks it up via polling and responds.

**Why file-based IPC instead of sockets/stdin:**
- Zero infrastructure — no port allocation, no socket cleanup, no daemon
- Survives process restarts — `--replay` reads `drawer.html` from disk
- Trivially debuggable — `cat ~/.pointer/drawer/drawer.html` shows current state
- Works with any panel implementation (Chrome, Swift, WebView, whatever)

## File Layout

```
pointer/
├── panel/
│   ├── PointerPanel.swift    ← ~250 lines, the frameless webview window
│   ├── Makefile              ← swiftc build command
│   └── PointerPanel          ← pre-compiled binary (~300KB, .gitignore)
│
├── config/
│   ├── skhdrc                ← Hotkey config (optional upgrade from Automator)
│   └── check-permissions.sh  ← Pre-flight: AX + Screen Recording
│
├── mcp/
│   ├── mcp-utils.js
│   └── desktop/index.js      ← 10 tools (unchanged)
│
├── agent/
│   ├── pointer-drawer.js     ← Updated: spawns PointerPanel instead of Chrome
│   ├── pointer.js
│   ├── pointer-select.js
│   └── pointer-buffer.js
│
├── extensions/
│   ├── README.md
│   ├── manifest.json
│   ├── terminal/index.js
│   ├── browser/index.js
│   ├── git/index.js
│   └── cloud/index.js
│
├── scripts/
│   ├── install-hotkeys.sh    ← Updated: try skhd, fall back to Automator
│   └── install-rightclick-service.sh
│
└── docs/
    ├── README.md
    ├── user/
    └── design/
        └── low-level-design.md  ← This file
```

## Migration Path

| Step | What | Impact |
|------|------|--------|
| 1 | Write `panel/PointerPanel.swift` | Panel works standalone with any HTML file |
| 2 | Update `pointer-drawer.js` → spawn PointerPanel | No more Chrome dependency for new invocations |
| 3 | Add `config/skhdrc` + detect in install script | Power users get sub-5ms hotkeys |
| 4 | Deprecate Automator path (keep as fallback) | Both work, no breakage |
| 5 | `--replay` mode → PointerPanel reads cached HTML | Same behavior, native window |

## Why This Is Simple

1. **One Swift file.** 250 lines, no external deps, no Swift Package Manager, no Xcode project.
2. **No daemons.** Panel is spawned, shows a window, dies when closed. skhd is the only background process (optional).
3. **File-based IPC.** Not sockets, not HTTP, not RPC. Write to a file, the other side picks it up.
4. **Chrome removed.** No more 150MB browser process, no JXA window manipulation, no flash-on-reload.
5. **skhd is optional.** Automator services still work. Zero-config path stays.
