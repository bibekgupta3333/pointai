# Pointer System Design & WBS — Tauri Panel Implementation

## Architecture Diagram

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {
  'background': '#0d1117',
  'primaryColor': '#1f2937',
  'primaryTextColor': '#e6e6e6',
  'primaryBorderColor': '#30363d',
  'lineColor': '#58a6ff',
  'secondaryColor': '#161b22',
  'tertiaryColor': '#21262d',
  'clusterBkg': '#161b22',
  'clusterBorder': '#30363d',
  'fontSize': '13px',
  'fontFamily': '-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif'
}}}%%
flowchart TB
    classDef user fill:#4f46e5,stroke:#6366f1,color:#fff,stroke-width:1.5
    classDef svc fill:#57534e,stroke:#78716c,color:#fff,stroke-width:1.5
    classDef agent fill:#059669,stroke:#34d399,color:#fff,stroke-width:1.5
    classDef mcp fill:#65a30d,stroke:#a3e635,color:#fff,stroke-width:1.5
    classDef tauri fill:#7c3aed,stroke:#a78bfa,color:#fff,stroke-width:1.5
    classDef storage fill:#d97706,stroke:#fbbf24,color:#fff,stroke-width:1.5
    classDef provider fill:#0284c7,stroke:#38bdf8,color:#fff,stroke-width:1.5
    classDef edgeLabel fill:#0d1117,color:#58a6ff,stroke:none

    subgraph User["User Interaction"]
        Hotkey["⌨ Hotkey Press\n(⌥Space / ⌥R)"]:::user
        Close["✕ Close Panel\n(⌘W)"]:::user
    end

    subgraph Services["Background Services"]
        skhd["skhd Daemon\n~/.config/skhd/skhdrc"]:::svc
        Auto["Automator Service\n(fallback)"]:::svc
    end

    subgraph Agent["Agent Layer (Node.js)"]
        PD["pointer-drawer.js\nEntry Point"]:::agent
        PP["pointer.js\nPrompt Builder"]:::agent
        PB["pointer-buffer.js\nConversation Buffer"]:::agent
        PS["pointer-select.js\nText Selection"]:::agent
        PC["pointer-context.js\nContext Capture"]:::agent
    end

    subgraph MCP["Desktop Service (Node.js MCP)"]
        MCP1["get_active_application"]:::mcp
        MCP2["get_active_url"]:::mcp
        MCP3["get_selected_text"]:::mcp
        MCP4["get_mouse_position"]:::mcp
        MCP5["get_screen_region"]:::mcp
        MCP6["get_clipboard"]:::mcp
        MCP7["get_foreground_window_info"]:::mcp
        MCP8["get_system_theme"]:::mcp
        MCP9["press_keys"]:::mcp
        MCP10["open_application"]:::mcp
    end

    subgraph TauriPanel["Tauri Panel (~3MB app)"]
        RUST["Rust Backend\n• Window setup (frameless, on-top)\n• File stat command (check mtime)\n• Position from CLI args"]:::tauri
        HTML["HTML/CSS Frontend\n• Load drawer content\n• Poll for changes (500ms)\n• Animated transitions\n• Input field for follow-up"]:::tauri
    end

    subgraph Storage["File System"]
        D1["~/.pointer/drawer/drawer.html"]:::storage
        D2["~/.pointer/drawer/input.json"]:::storage
        D3["~/.pointer/data/buffer.db"]:::storage
    end

    subgraph Provider["AI Provider"]
        OC["opencode\n(stdin/stdout)"]:::provider
        CC["Claude Code\n(stdin/stdout)"]:::provider
    end

    Hotkey -->|"triggers script"| skhd
    Hotkey -.->|"fallback"| Auto
    skhd -->|"spawns"| PD
    Auto -->|"spawns"| PD

    PD -->|"get context"| MCP1
    PD -->|"get context"| MCP3
    PD -->|"get context"| MCP4
    PD -->|"get context"| MCP8
    PD -->|"get context"| MCP5

    PD ==o|"1. spawn --x 842 --y 533"| TauriPanel
    PD ==>|"2. write HTML (start)"| D1
    TauriPanel -.->|"3. poll mtime"| D1
    D1 ==>|"4. read content"| TauriPanel
    D1 -.->|"5. auto-reload"| TauriPanel

    PD ==>|"6. pipe query"| OC
    OC ==>|"7. stream response"| PD
    PD ==>|"8. write HTML (result)"| D1
    D1 -.->|"9. auto-reload"| TauriPanel

    TauriPanel -.->|"10. follow-up →"| D2
    D2 -.->|"11. poll input"| PD
    PD ==>|"12. next query"| OC

    PD -->|"write context"| D3
    PB -->|"read buffer"| D3

    Close -->|"window.close() → exit"| TauriPanel
```

## Data Flow — Hotkey to Response

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {
  'background': '#0d1117',
  'primaryColor': '#1f2937',
  'primaryTextColor': '#e6e6e6',
  'primaryBorderColor': '#30363d',
  'lineColor': '#58a6ff',
  'secondaryColor': '#161b22',
  'tertiaryColor': '#21262d',
  'actorBkg': '#1f2937',
  'actorTextColor': '#e6e6e6',
  'actorLineColor': '#58a6ff',
  'signalColor': '#58a6ff',
  'signalTextColor': '#58a6ff',
  'noteBkgColor': '#1f2937',
  'noteTextColor': '#e6e6e6',
  'noteBorderColor': '#30363d',
  'fontSize': '13px',
  'fontFamily': '-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif'
}}}%%
sequenceDiagram
    participant U as User
    participant K as skhd
    participant A as Agent
    participant M as MCP
    participant P as Panel
    participant F as drawer/
    participant AI as opencode

    U->>K: Press ⌥Space
    activate K
    K->>A: Spawn pointer-drawer.js
    deactivate K
    activate A
    A->>M: Get selected text + mouse position
    activate M
    M-->>A: "func foo()" @ (842, 533)
    deactivate M
    A->>P: Spawn Panel --x 842 --y 533
    activate P
    Note over P: Frameless window\ntracks cursor
    A->>F: Write drawer.html
    activate F
    P->>F: Poll mtime (500ms)
    F-->>P: file changed
    P->>F: Read file
    F-->>P: HTML content
    deactivate F
    Note over P: Renders spinner\n+ "Thinking..."
    A->>AI: Pipe query + context
    activate AI
    AI-->>A: Stream response (tokens)
    deactivate AI
    A->>F: Write drawer.html
    activate F
    F-->>P: file changed (auto-reload)
    deactivate F
    Note over P: Renders response\nwith fade-in
    U->>P: Type follow-up
    P->>F: Write input.json
    activate F
    A->>F: Poll input.json
    F-->>A: new query
    deactivate F
    A->>AI: Pipe follow-up
    activate AI
    AI-->>A: Stream response
    deactivate AI
    A->>F: Write drawer.html
    activate F
    F-->>P: file changed
    deactivate F
    U->>P: Press ⌘W
    P->>P: exit(0)
    deactivate P
    deactivate A
```

## Component Interaction

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {
  'background': '#0d1117',
  'primaryColor': '#1f2937',
  'primaryTextColor': '#e6e6e6',
  'primaryBorderColor': '#30363d',
  'lineColor': '#58a6ff',
  'secondaryColor': '#161b22',
  'tertiaryColor': '#21262d',
  'clusterBkg': '#161b22',
  'clusterBorder': '#30363d',
  'fontSize': '13px',
  'fontFamily': '-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif'
}}}%%
flowchart LR
    subgraph IPC["File-Based IPC"]
        direction TB
        W1["Agent writes\nHTML → drawer.html"]:::writer
        F1["drawer.html"]:::file
        W2["Panel writes\ninput.json"]:::writer
        F2["input.json"]:::file
        R1["Panel polls\nmtime"]:::reader
        R2["Agent polls\ninput.json"]:::reader
    end

    W1 ==> F1
    F1 -.-> R1
    W2 ==> F2
    F2 -.-> R2

    classDef writer fill:#059669,stroke:#34d399,color:#fff,stroke-width:1.5
    classDef reader fill:#7c3aed,stroke:#a78bfa,color:#fff,stroke-width:1.5
    classDef file fill:#d97706,stroke:#fbbf24,color:#fff,stroke-width:2.5

    I1["Why files?\n• Zero infrastructure\n• Survive restarts\n• Human-debuggable\n• No port conflicts\n• No socket cleanup"]:::why
    I2["No Tauri IPC needed\nNo invoke(), no events\nNo capabilities boilerplate"]:::why2

    classDef why fill:#1e293b,stroke:#38bdf8,color:#bae6fd,stroke-width:1
    classDef why2 fill:#1e293b,stroke:#f472b6,color:#f9a8d4,stroke-width:1
```

## Deployment Architecture

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {
  'background': '#0d1117',
  'primaryColor': '#1f2937',
  'primaryTextColor': '#e6e6e6',
  'primaryBorderColor': '#30363d',
  'lineColor': '#58a6ff',
  'secondaryColor': '#161b22',
  'tertiaryColor': '#21262d',
  'clusterBkg': '#161b22',
  'clusterBorder': '#30363d',
  'fontSize': '13px',
  'fontFamily': '-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, Helvetica, Arial, sans-serif'
}}}%%
flowchart TB
    classDef dev fill:#1e3a5f,stroke:#3b82f6,color:#bfdbfe,stroke-width:1.5
    classDef build fill:#3b1f3b,stroke:#a855f7,color:#e9d5ff,stroke-width:1.5
    classDef install fill:#1e3b2f,stroke:#22c55e,color:#bbf7d0,stroke-width:1.5

    subgraph Dev["Development"]
        D1["npm create tauri-app"]:::dev
        D2["Replace src/\nwith panel frontend"]:::dev
        D3["Replace src-tauri/src/\nwith minimal Rust"]:::dev
        D4["Configure tauri.conf.json"]:::dev
    end

    subgraph Build["Build Pipeline"]
        B1["cargo tauri build --release"]:::build
        B2["pointer-panel.app\n(~3MB)"]:::build
    end

    subgraph Install["Install"]
        I1["Copy to pointer/panel/"]:::install
        I2["Agent script:\nspawn panel with --x --y"]:::install
    end

    D1 --> D2 --> D3 --> D4
    D4 ==> B1
    B1 ==> B2
    B2 ==> I1
    I1 --> I2
```

---

## Work Breakdown Structure — Tauri Panel Implementation

### Phase 0: Scaffold (Effort: 15 min)

```
┌─────────────────────────────────────────────────────┐
│ WBS 1: Project Skeleton                             │
│ └─ 1.1 Create Tauri project                         │
│     └─ Commands:                                    │
│         npm create tauri-app@latest                  │
│         → name: pointer-panel                       │
│         → frontend: React + TypeScript              │
│         → pkg manager: npm                          │
│                                                      │
│ └─ 1.2 Organize source structure                    │
│     └─ Keep React entrypoint under src/main.tsx     │
│     └─ Keep panel components under src/panel/       │
│     └─ Keep src-tauri/ directory structure          │
└─────────────────────────────────────────────────────┘
```

#### Verify Phase 0

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 0: Scaffold Verification                     │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 0                 │
│                                                      │
│ Run each check. All must pass before Phase 1.       │
│                                                      │
│  0.1  File structure                                 │
│       tree src-tauri/src/                            │
│       → Expect: main.rs + lib.rs exist              │
│                                                      │
│  0.2  Tauri config exists                            │
│       ls src-tauri/tauri.conf.json                   │
│       → Expect: file found                           │
│                                                      │
│  0.3  Boilerplate removed                            │
│       ls src/                                        │
│       → Expect: NO App.tsx, main.ts, styles.css     │
│       → Expect: index.html exists (or ready)        │
│                                                      │
│  0.4  Dependencies installable                       │
│       cd src-tauri && cargo check                    │
│       → Expect: compiles (network fetches crates)    │
│                                                      │
│  0.5  npm deps installable                           │
│       npm install && ls node_modules/@tauri-apps/api │
│       → Expect: 0 errors                            │
└─────────────────────────────────────────────────────┘
```

### Phase 1: Rust Backend (Effort: 2 hrs)

**Goal:** A single Rust file that opens a frameless, transparent, always-on-top window with CLI args for position.

```
┌─────────────────────────────────────────────────────┐
│ WBS 2: Rust Backend (src-tauri/src/lib.rs)          │
│                                                      │
│ 2.1 Parse CLI arguments                             │
│     └─ Accept: --x <int> --y <int> (default: center)│
│     └─ Use: std::env::args() — no clap crate        │
│                                                      │
│ 2.2 Create window                                    │
│     └─ decorations(false) — no titlebar             │
│     └─ transparent(true) — no bg                    │
│     └─ always_on_top(true) — above other windows    │
│     └─ inner_size(440, 600)                         │
│     └─ position(x, y)                               │
│     └─ title("Pointer") — for window manager        │
│     └─ macOSPrivateApi: true — required for transp. │
│                                                      │
│ 2.3 Implement check_mtime command                    │
│     └─ Input: path: String                          │
│     └─ Output: u64 (unix timestamp of last modify)  │
│     └─ Code: std::fs::metadata(path)?.modified()    │
│              .unwrap().duration_since(UNIX_EPOCH)    │
│              .unwrap().as_millis() as u64            │
│     └─ Register: invoke_handler(generate_handler![]) │
│                                                      │
│ 2.4 Implement read_file command                      │
│     └─ Input: path: String                          │
│     └─ Output: String (file contents)               │
│     └─ Code: std::fs::read_to_string(path)          │
│     └─ Register in handler list                     │
│                                                      │
│ TOTAL: ~30 lines Rust                               │
└─────────────────────────────────────────────────────┘
```

**Complete Rust code (`src-tauri/src/lib.rs`):**

```rust
#[tauri::command]
fn check_mtime(path: String) -> u64 {
    std::fs::metadata(&path)
        .and_then(|m| m.modified())
        .map(|t| t.duration_since(std::time::UNIX_EPOCH).unwrap().as_millis() as u64)
        .unwrap_or(0)
}

#[tauri::command]
fn read_file(path: String) -> String {
    std::fs::read_to_string(&path).unwrap_or_default()
}

pub fn run() {
    let args: Vec<String> = std::env::args().collect();
    let mut x = 400i32;
    let mut y = 200i32;
    for (i, arg) in args.iter().enumerate() {
        match arg.as_str() {
            "--x" => x = args.get(i + 1).and_then(|v| v.parse().ok()).unwrap_or(400),
            "--y" => y = args.get(i + 1).and_then(|v| v.parse().ok()).unwrap_or(200),
            _ => {}
        }
    }

    tauri::Builder::default()
        .setup(move |app| {
            tauri::WebviewWindowBuilder::new(
                app, "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .inner_size(440.0, 600.0)
            .position(x as f64, y as f64)
            .build()?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![check_mtime, read_file])
        .run(tauri::generate_context!())
        .expect("error while running pointer panel");
}
```

**Config (`src-tauri/tauri.conf.json`):**

```json
{
  "productName": "pointer-panel",
  "version": "0.1.0",
  "build": {
    "frontendDist": "../dist"
  },
  "app": {
    "windows": [],
    "security": { "csp": null },
    "macOSPrivateApi": true
  },
  "bundle": {
    "active": true,
    "targets": "dmg"
  }
}
```

**Capabilities (`src-tauri/capabilities/default.json`):**

```json
{
  "identifier": "default",
  "windows": ["main"],
  "permissions": ["core:default", "core:window:default"]
}
```

**Other files (auto-generated, unmodified):**

| File | Lines | Notes |
|------|-------|-------|
| `src-tauri/Cargo.toml` | 14 | Auto-generated by `npm create tauri-app` |
| `src-tauri/build.rs` | 3 | `fn main() { tauri_build::build() }` |
| `src-tauri/src/main.rs` | 3 | `fn main() { pointer_panel_lib::run() }` |

---

#### Verify Phase 1

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 1: Rust Backend Verification                 │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 1                 │
│                                                      │
│ Run each check. All must pass before Phase 2.       │
│                                                      │
│  1.1  Binary compiles                                │
│       cd src-tauri && cargo build                    │
│       → Expect: exit code 0, no errors              │
│                                                      │
│  1.2  Window is frameless                            │
│       cargo tauri dev (or run -- --x 400 --y 200)   │
│       → Visual: window has NO titlebar, traffic     │
│         lights, or resize handles                   │
│                                                      │
│  1.3  Window is always-on-top                        │
│       → Visual: window stays above all other apps    │
│                                                      │
│  1.4  Window has correct size                        │
│       → Visual: window is 440×600px                  │
│                                                      │
│  1.5  Window accepts position args                   │
│       run -- --x 100 --y 100                         │
│       → Visual: window opens at top-left of screen  │
│                                                      │
│  1.6  check_mtime command works                      │
│       Create test file:                              │
│         echo "hello" > /tmp/test-watch.html          │
│       Add temp test in lib.rs or use tauri inspect   │
│       → Invoke returns non-zero u64 for existing    │
│         file, 0 for missing file                     │
│                                                      │
│  1.7  read_file command works                        │
│       → Invoke with /tmp/test-watch.html            │
│       → Returns "hello\n"                            │
│       → Invoke with /tmp/nonexistent.html           │
│       → Returns "" (not crash)                       │
│                                                      │
│  1.8  Window closes on ⌘W                            │
│       → Visual: process exits, no orphan             │
│                                                      │
│  1.9  Build is incremental                           │
│       cargo build (second time)                      │
│       → Expect: <30 seconds                          │
└─────────────────────────────────────────────────────┘
```

### Phase 2: Frontend HTML/CSS/JS (Effort: 4 hrs)

**Goal:** A single HTML file that polls `drawer.html` and renders it.

```
┌─────────────────────────────────────────────────────┐
│ WBS 3: Frontend (src/index.html)                     │
│                                                      │
│ 3.1 HTML skeleton                                   │
│     └─ <html>, <head>, one <div id="content">      │
│     └─ No framework, no npm packages                │
│     └─ Inline CSS (<style>...</style>)              │
│     └─ Inline JS (<script>...</script>)             │
│                                                      │
│ 3.2 CSS: Panel styling                              │
│     └─ body: transparent bg, no scrollbar           │
│     └─ #content: rounded corners, glass effect      │
│     └─ Spinner animation (@keyframes pulse)         │
│     └─ Typography: system font, 14px                │
│     └─ Transitions: opacity 0.3s on content change  │
│                                                      │
│ 3.3 JS: Polling loop                                │
│     └─ import { invoke } from '@tauri-apps/api/core'│
│     └─ setInterval(500ms):                          │
│         1. invoke('check_mtime', {path})            │
│         2. if mtime !== lastMtime →                 │
│            invoke('read_file', {path})               │
│            → update innerHTML                        │
│         3. apply fade-in transition                 │
│     └─ Initial load on window load                  │
│                                                      │
│ 3.4 JS: File path resolution                        │
│     └─ Resolve ~/.pointer/drawer/drawer.html        │
│     └─ Hardcode or pass via Tauri config            │
│     └─ Must match agent script's write path         │
│                                                      │
│ TOTAL: ~120 lines (80 CSS + 40 JS)                  │
└─────────────────────────────────────────────────────┘
```

**Index HTML (`src/index.html`):**

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    background: transparent;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
    font-size: 14px;
    line-height: 1.5;
    color: #e0e0e0;
    overflow: hidden;
    height: 100vh;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 12px;
  }
  #content {
    width: 100%;
    max-height: 576px;
    background: rgba(30, 30, 30, 0.92);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-radius: 12px;
    padding: 16px;
    overflow-y: auto;
    border: 1px solid rgba(255, 255, 255, 0.08);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
    opacity: 0;
    transition: opacity 0.3s ease;
  }
  #content.visible { opacity: 1; }
  #content::-webkit-scrollbar { width: 4px; }
  #content::-webkit-scrollbar-thumb {
    background: rgba(255,255,255,0.15);
    border-radius: 2px;
  }
  pre {
    background: rgba(255,255,255,0.05);
    border-radius: 6px;
    padding: 8px 12px;
    overflow-x: auto;
    font-family: 'SF Mono', 'Cascadia Code', monospace;
    font-size: 13px;
  }
  code { font-family: 'SF Mono', monospace; font-size: 13px; }
  a { color: #6ea8fe; }
  .spinner {
    display: inline-block;
    width: 16px; height: 16px;
    border: 2px solid rgba(255,255,255,0.1);
    border-top-color: #6ea8fe;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    margin-right: 8px;
    vertical-align: middle;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
</style>
</head>
<body>
<div id="content"></div>
<script type="module">
import { invoke } from '@tauri-apps/api/core';

const CONTENT = document.getElementById('content');
const HOME = '/Users/bibekgupta'; // FIXME: use home_dir detection
const PATH = HOME + '/.pointer/drawer/drawer.html';
let lastMtime = 0;

async function load() {
  const [mtime, html] = await Promise.all([
    invoke('check_mtime', { path: PATH }),
    invoke('read_file', { path: PATH })
  ]);
  if (mtime !== lastMtime) {
    lastMtime = mtime;
    CONTENT.classList.remove('visible');
    setTimeout(() => {
      CONTENT.innerHTML = html;
      CONTENT.classList.add('visible');
    }, 150);
  }
}

// Poll every 500ms
setInterval(load, 500);
load();
</script>
</body>
</html>
```

---

#### Verify Phase 2

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 2: Frontend Verification                     │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 2                 │
│                                                      │
│ Run each check. All must pass before Phase 3.       │
│                                                      │
│  2.1  Panel renders HTML                             │
│       Create test drawer:                            │
│         mkdir -p ~/.pointer/drawer                   │
│         echo '<p>Hello from Pointer</p>' >           │
│           ~/.pointer/drawer/drawer.html              │
│       Launch panel                                   │
│       → Visual: "Hello from Pointer" appears         │
│                                                      │
│  2.2  Panel auto-reloads on file change              │
│       While panel is open:                           │
│         echo '<p>Updated content</p>' >              │
│           ~/.pointer/drawer/drawer.html              │
│       → Visual: content updates within ~1s           │
│         with fade-in animation                       │
│                                                      │
│  2.3  Spinner shows for empty content                │
│         echo '<div class="spinner"></div>' >          │
│           ~/.pointer/drawer/drawer.html              │
│       → Visual: animated spinner visible             │
│                                                      │
│  2.4  Transparent background                         │
│       → Visual: desktop wallpaper visible behind     │
│         the panel text, no solid bg square           │
│                                                      │
│  2.5  Code blocks render correctly                   │
│         echo '<pre><code>const x = 1;</code></pre>'  │
│           > ~/.pointer/drawer/drawer.html            │
│       → Visual: monospace font, dark bg, rounded    │
│                                                      │
│  2.6  Long content scrolls                           │
│       Generate 50 lines of text into drawer.html     │
│       → Visual: panel scrolls, scrollbar visible    │
│                                                      │
│  2.7  No console errors                              │
│       cargo tauri dev → open DevTools (Cmd+Shift+I)  │
│       → Expect: no red errors in console             │
│                                                      │
│  2.8  Empty file doesn't crash                       │
│         echo '' > ~/.pointer/drawer/drawer.html      │
│       → Panel shows blank content, no error state   │
│                                                      │
│  2.9  No file doesn't crash                          │
│         rm ~/.pointer/drawer/drawer.html             │
│       → Panel shows blank, no crash, no error popup │
└─────────────────────────────────────────────────────┘
```

### Phase 3: Configuration (Effort: 30 min)

```
┌─────────────────────────────────────────────────────┐
│ WBS 4: Configuration Files                          │
│                                                      │
│ 4.1 tauri.conf.json                                 │
│     └─ 27 lines (as shown above)                    │
│     └─ No CSP restrictions (null)                   │
│     └─ macOSPrivateApi: true (transparency)         │
│     └─ No plugins, no sidecars, no shell            │
│                                                      │
│ 4.2 capabilities/default.json                       │
│     └─ 8 lines                                      │
│     └─ core:default + core:window:default only      │
│     └─ Custom commands need NO capability entries   │
│                                                      │
│ 4.3 Cargo.toml                                       │
│     └─ Dependencies: tauri alone (no plugins)       │
│     └─ No notify crate, no serde (unless needed)    │
└─────────────────────────────────────────────────────┘
```

#### Verify Phase 3

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 3: Configuration Verification                │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 3                 │
│                                                      │
│ Run each check. All must pass before Phase 4.       │
│                                                      │
│  3.1  tauri.conf.json is valid JSON                  │
│       python3 -c "import json; json.load(            │
│         open('src-tauri/tauri.conf.json'))"          │
│       → Expect: no parse error                       │
│                                                      │
│  3.2  macOSPrivateApi is true                        │
│       grep 'macOSPrivateApi' src-tauri/tauri.conf.json│
│       → Expect: "macOSPrivateApi": true             │
│                                                      │
│  3.3  CSP is null (no restrictions)                  │
│       grep '"csp"' src-tauri/tauri.conf.json         │
│       → Expect: "csp": null                         │
│                                                      │
│  3.4  capabilities JSON is valid                     │
│       python3 -c "import json; json.load(            │
│         open('src-tauri/capabilities/default.json'))"│
│       → Expect: no parse error                       │
│                                                      │
│  3.5  Only essential permissions                     │
│       cat src-tauri/capabilities/default.json        │
│       → Expect: ONLY core:default +                  │
│         core:window:default, no plugins              │
│                                                      │
│  3.6  Build succeeds with config                     │
│       cd src-tauri && cargo build                    │
│       → Expect: exit code 0                          │
└─────────────────────────────────────────────────────┘
```

### Phase 4: Integration with Agent (Effort: 2 hrs)

```
┌─────────────────────────────────────────────────────┐
│ WBS 5: Agent Script Integration                      │
│                                                      │
│ 5.1 Update pointer-drawer.js                         │
│     └─ Replace openDrawer() (Chrome+JXA):           │
│          BEFORE:                                     │
│            write HTML → osascript to open Chrome     │
│          AFTER:                                      │
│            write HTML → spawn pointer-panel.app      │
│                        --args --x {x} --y {y}        │
│                                                      │
│ 5.2 Panel lifecycle                                  │
│     └─ Spawn once: only if not already running      │
│     └─ Detect running: `pgrep -f pointer-panel`     │
│     └─ On replay (Replay): panel already open         │
│     └─ On new query (⌥Space): same panel, new content  │
│                                                      │
│ 5.3 File path alignment                              │
│     └─ Agent writes: ~/.pointer/drawer/drawer.html  │
│     └─ Panel reads: same path                       │
│     └─ Must match exactly (no ~ expansion mismatch) │
│     └─ Create ~/.pointer/drawer/ on first run       │
│                                                      │
│ 5.4 Error handling                                   │
│     └─ If panel fails to launch: fall back to       │
│        writing HTML only (user opens manually)       │
│     └─ Log panel stderr to file for debugging       │
└─────────────────────────────────────────────────────┘
```

**Updated agent snippet (`src/agent/pointer-drawer.js`):**

```javascript
function spawnPanel(x, y) {
  const panelPath = path.join(__dirname, '..', 'panel', 'pointer-panel.app');
  // Spawn app with position args
  const proc = spawn('open', [
    panelPath,
    '--args', '--x', String(x), '--y', String(y)
  ], { detached: true, stdio: 'ignore' });
  proc.unref();
}
```

---

#### Verify Phase 4

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 4: Integration Verification                  │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 4                 │
│                                                      │
│ Run each check. All must pass before Phase 5.       │
│                                                      │
│  4.1  Panel spawns from agent script                 │
│       node src/agent/pointer-drawer.js (dry-run flag)   │
│       or manually run:                               │
│         open panel/pointer-panel.app --args          │
│           --x 842 --y 533                            │
│       → Visual: panel opens at correct position     │
│                                                      │
│  4.2  File path alignment (agent ↔ panel)           │
│       grep 'drawer.html' src/agent/pointer-drawer.js    │
│       grep 'drawer.html' src/index.html              │
│       → Both point to ~/.pointer/drawer/drawer.html │
│         (exact same expanded path)                   │
│                                                      │
│  4.3  Agent writes HTML → panel picks it up         │
│       mkdir -p ~/.pointer/drawer                     │
│       Run agent script with context                  │
│       → Visual: panel shows context + response       │
│         within 2 seconds of writing                  │
│                                                      │
│  4.4  Single panel (no duplicates)                   │
│       Run agent twice without closing                │
│       → `pgrep -f pointer-panel | wc -l` ≤ 1        │
│                                                      │
│  4.5  Fallback works if panel unavailable            │
│       mv panel/pointer-panel.app panel/hidden.app    │
│       Run agent                                      │
│       → Expect: HTML is written to disk, no crash    │
│       mv panel/hidden.app panel/pointer-panel.app    │
│                                                      │
│  4.6  ⌘W closes panel cleanly                        │
│       Open panel via agent, press ⌘W                 │
│       → `pgrep -f pointer-panel | wc -l` = 0        │
│       → No zombie processes                          │
│                                                      │
│  4.7  Replay opens existing HTML                     │
│       Ensure ~/.pointer/drawer/drawer.html has       │
│       content from a previous session                │
│       Run agent with --replay flag                   │
│       → Visual: previous conversation appears        │
└─────────────────────────────────────────────────────┘
```

### Phase 5: Build & Package (Effort: 30 min)

```
┌─────────────────────────────────────────────────────┐
│ WBS 6: Build & Distribute                            │
│                                                      │
│ 6.1 First build                                       │
│     └─ cargo tauri build --release                   │
│     └─ ~5-15 minutes (compiling Rust + webview)      │
│     └─ Output: src-tauri/target/release/             │
│                pointer-panel.app (~3MB)              │
│                                                      │
│ 6.2 Subsequent builds                                 │
│     └─ cargo tauri build --release (cached)          │
│     └─ ~30-60 seconds (only rebuild changed code)    │
│                                                      │
│ 6.3 Copy to pointer repo                              │
│     └─ Copy pointer-panel.app → pointer/panel/       │
│     └─ .gitignore: panel/*.app (don't commit binary) │
│     └─ Install: npm script or build.sh               │
│                                                      │
│ 6.4 Dev iteration                                     │
│     └─ cargo tauri dev                               │
│     └─ Opens dev window + hot-reload on HTML changes │
│     └─ DevTools available (Cmd+Shift+I in webview)   │
└─────────────────────────────────────────────────────┘
```

---

#### Verify Phase 5

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 5: Build & Package Verification              │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 5                 │
│                                                      │
│ Run each check. All must pass before Phase 6.       │
│                                                      │
│  5.1  Release build succeeds                         │
│       cd src-tauri && cargo tauri build --release    │
│       → Expect: exit code 0                          │
│       → Output: src-tauri/target/release/            │
│         pointer-panel.app exists                     │
│                                                      │
│  5.2  Binary size is reasonable                      │
│       du -sh src-tauri/target/release/pointer-panel  │
│         .app/Contents/MacOS/pointer-panel            │
│       → Expect: <10 MB (release, stripped)           │
│                                                      │
│  5.3  Binary copies correctly                        │
│       mkdir -p ../panel                              │
│       cp -r pointer-panel.app ../panel/              │
│       open ../panel/pointer-panel.app                │
│       → Visual: panel opens normally                 │
│                                                      │
│  5.4  Binary works from outside src-tauri            │
│       cd /tmp && open ~/path/to/pointer-panel.app    │
│         --args --x 500 --y 300                       │
│       → Visual: panel opens at correct position      │
│                                                      │
│  5.5  .gitignore prevents binary commit              │
│       cd .. && git status panel/                     │
│       → Expect: pointer-panel.app NOT staged         │
│         (or listed in .gitignore)                    │
│                                                      │
│  5.6  Dev mode still works                           │
│       cd src-tauri && cargo tauri dev                │
│       → Dev window opens with hot-reload             │
└─────────────────────────────────────────────────────┘
```

### Phase 6: Integration Testing (Effort: 1 hr)

```
┌─────────────────────────────────────────────────────┐
│ ✅ Gate 6: Full System Test                          │
│                                                      │
│ Auto: bash scripts/verify-panel.sh 6                 │
│                                                      │
│ These tests validate the COMPLETE flow end-to-end.  │
│ Run AFTER all 5 previous gates pass.                 │
│                                                      │
│ 7.1 Happy path — Drawer (⌥Space)                        │
│     └─ Select text in any app                        │
│     └─ Press Option+Space                          │
│     └─ Expect:                                       │
│       ├─ Panel opens at cursor proximity             │
│       ├─ Spinner appears ("Thinking...")             │
│       ├─ Provider response appears in panel          │
│       └─ Panel stays open for follow-up              │
│                                                      │
│ 7.2 Happy path — Region (⌥R)                        │
│     └─ Press Option+R                          │
│     └─ Drag selection area                           │
│     └─ Expect:                                       │
│       ├─ Panel opens                                │
│       └─ Screenshot + analysis appears               │
│                                                      │
│ 7.3 Happy path — Replay (Replay)                        │
│     └─ Close panel                                   │
│     └─ Click Replay inside the panel                    │
│     └─ Expect: previous conversation restored        │
│                                                      │
│ 7.4 Edge cases                                        │
│     └─ No text selected → prompts for manual input   │
│     └─ Panel opened while provider is responding     │
│     └─ Rapid hotkey presses (debounce)                │
│     └─ drawer.html deleted mid-session                │
│     └─ Multiple monitors (panel on correct screen)   │
│     └─ Dark mode vs light mode (theme consistency)   │
│                                                      │
│ 7.5 Recovery                                          │
│     └─ Kill panel process → agent handles gracefully │
│     └─ Kill provider process → agent re-spawns       │
│     └─ ~/.pointer/drawer/ deleted → recreated        │
│                                                      │
│ 7.6 Cleanup                                           │
│     └─ No orphaned processes after all tests         │
│     └─ pgrep -f pointer-panel → empty                │
│     └─ pgrep -f opencode → empty (if provider done)  │
└─────────────────────────────────────────────────────┘
```

---

## Simplifications That Keep This Tauri Easy

| Complexity | Normal Tauri approach | Our simplification |
|---|---|---|
| Frontend framework | React/Vue/Svelte + TS + bundler | **React + TSX via Vite.** JSX is compiled before Tauri loads it |
| NPM dependencies | @tauri-apps/api + framework + tooling | **@tauri-apps/api + React** for maintainable panel UI |
| Rust dependencies | serde, tokio, notify, reqwest, plugins | **Tauri alone** (zero extra crates) |
| IPC model | Custom events, channels, streaming | **Polling via 2 Rust commands.** No events, no streaming |
| Capabilities | Per-plugin permissions, scoped paths | **core:default + core:window:default** (built-in) |
| CSP | Tight CSP for security hardening | **null** (no restrictions for local tool) |
| Plugins | fs, shell, dialog, updater, etc. | **Zero plugins** |
| Sidecars | Bundled Python/Node binaries | **Not needed** (agent spawns panel, not vice versa) |
| CI pipeline | Cross-platform build matrix | **macOS only, local `cargo tauri build`** |

## Total Implementation Effort

| Phase | Files | Lines | Time | Verify gate |
|-------|-------|-------|------|-------------|
| 0. Scaffold | auto-generated | — | 15 min | Gate 0: structure + deps |
| 1. Rust backend | modular `src-tauri/src/*` | small | 2 hrs | Gate 1: compile + window behavior |
| 2. Frontend | React files under `src/panel/*` | small | 4 hrs | Gate 2: render + reload + edges |
| 3. Config | 2 files (JSON) | ~35 lines | 30 min | Gate 3: valid JSON + build |
| 4. Agent integration | 1 file (`pointer-drawer.js`) | ~10 lines changed | 2 hrs | Gate 4: spawn + path alignment |
| 5. Build & package | — | — | 15 min + compile | Gate 5: release binary + size |
| 6. Integration testing | — | — | 1 hr | Full end-to-end tests |
| **Total** | **5 files modified** | **~195 lines** | **~10 hrs** | **6 gates** |

## File Tree (Final)

```
pointer/
├── panel/
│   └── pointer-panel.app        ← Built Tauri binary (~3MB, .gitignore)
│
├── src-tauri/                    ← Tauri project root
│   ├── Cargo.toml               ← 14 lines (auto-generated)
│   ├── build.rs                 ← 3 lines (auto-generated)
│   ├── tauri.conf.json          ← 27 lines
│   ├── capabilities/
│   │   └── default.json         ← 8 lines
│   └── src/
│       ├── main.rs
│       ├── lib.rs
│       ├── commands.rs
│       ├── paths.rs
│       └── window.rs
│
├── src/                         ← React/Tauri frontend
│   ├── index.html
│   ├── main.tsx
│   └── panel/
│       ├── PanelApp.tsx
│       ├── useDrawerHtml.ts
│       └── styles.css
│
├── agent/
│   └── pointer-drawer.js        ← ~10 lines changed (spawn panel)
│
├── config/
│   └── skhdrc                   ← Hotkey config (optional)
│
├── mcp/
│   └── desktop/index.js         ← Unchanged
│
├── docs/
│   ├── architecture/
│   │   ├── backend-tauri/
│   │   └── system-design-wbs.md   ← This file
│   ├── decisions/
│   │   ├── three-blind-spots.md
│   │   └── swift-vs-tauri-comparison.md
│   ├── design/
│   │   └── ui/
│   ├── guides/
│   │   └── provider-scaffold.md
│   └── planning/
│       └── tauri-backend-ui-tracking.md
│
└── package.json
```
