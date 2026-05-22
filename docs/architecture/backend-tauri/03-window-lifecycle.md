# 03 — Window Lifecycle

## Goal

Pointer’s panel should behave like a native desktop sidecar: immediate, stable, position-aware, always recoverable.

## Window Types

| Window | Purpose | Default Size |
|---|---|---:|
| Main panel | Conversation UI | 440×600 |
| Mini pill | Collapsed status | 180×44 |
| Debug window | Optional diagnostics | 720×520 |

Initial implementation can use one Tauri window and resize it for mini mode.

## Panel Creation

Current backend creates the panel in `setup` with:

- no decorations
- transparent background
- always-on-top
- explicit position from `--x`, `--y`

Target behavior:

```rust
WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
  .decorations(false)
  .transparent(true)
  .always_on_top(true)
  .inner_size(width, height)
  .position(x, y)
  .build()?;
```

## Startup Modes

Support CLI arguments or launch payloads:

```txt
--mode text
--mode region
--mode replay
--provider opencode
--x 842
--y 533
--dock cursor|left|right|top|bottom
```

## Window State Machine

```txt
NotRunning
  ↓ launch
Opening
  ↓ frontend-ready
Visible
  ↓ esc/collapse
Mini
  ↓ click/restore
Visible
  ↓ close
Closed
```

Provider activity can continue in `Mini` if the user collapses while thinking.

## Positioning Strategy

### Smart Cursor Positioning

Inputs:

- cursor `x`, `y`
- panel width/height
- screen bounds
- optional region rectangle

Rules:

1. Keep the panel fully inside screen bounds.
2. If cursor is on right half, open panel to the left of cursor.
3. If cursor is on left half, open panel to the right of cursor.
4. If region bounds are known, avoid covering the region.
5. Remember last dock mode.

Pseudo:

```rust
fn compute_panel_position(cursor, screen, panel) -> Position {
    let margin = 16.0;
    let x = if cursor.x + panel.width + margin < screen.width {
        cursor.x + margin
    } else {
        cursor.x - panel.width - margin
    };

    let y = cursor.y.min(screen.height - panel.height - margin).max(margin);
    Position { x, y }
}
```

## Docking Modes

| Mode | Behavior |
|---|---|
| `cursor` | Opens near current cursor |
| `left` | Docked left side, full height minus margins |
| `right` | Docked right side, full height minus margins |
| `top` | Docked top as wide strip |
| `bottom` | Docked bottom as wide strip |
| `remember` | Reuse last user placement |

## Mini Mode

Mini mode keeps Pointer present without consuming space.

```txt
┌──────────────────────┐
│ ↗ Pointer thinking…  │
└──────────────────────┘
```

Backend responsibilities:

- resize window
- move to safe corner or last mini position
- preserve session state
- restore to previous panel geometry

Frontend responsibilities:

- render compact UI
- click invokes `set_window_mode("restore")`

## Multi-Monitor Support

Backend should use Tauri monitor APIs:

- get current monitor from cursor position
- compute bounds for that monitor
- clamp panel position to visible area

Acceptance:

- hotkey on external monitor opens panel on same monitor
- replay uses previous monitor if still available, otherwise current monitor

## Focus Rules

Pointer should not aggressively steal focus.

Recommended:

- panel appears focused only when user needs to type follow-up
- while processing, allow source app to remain usable
- click panel/composer focuses panel
- close returns focus to previous app if possible

## Closing Behavior

Close should:

1. persist active session
2. cancel provider only if user explicitly chooses cancel, not normal close unless one-shot mode
3. hide/close window
4. keep replay metadata intact

## Duplicate Window Prevention

Backend should enforce a single active panel window.

When already running:

- new invocation sends an event/payload to existing window
- existing window updates context/session
- no duplicate process/window if possible

Short-term fallback:

- current `pgrep -f pointer-panel` check remains
- writing file updates existing panel

Target:

- use Tauri single-instance plugin or OS-level lock file

## Window Events

Emit to frontend:

| Event | When |
|---|---|
| `pointer://window-opened` | panel created |
| `pointer://window-focused` | panel gains focus |
| `pointer://window-mode` | dock/collapse/restore |
| `pointer://window-close-requested` | user tries to close |

## Acceptance Criteria

- Panel never appears off-screen.
- Panel does not duplicate on repeated hotkeys.
- `Cmd+W` and close button work.
- Mini mode preserves provider/session state.
- Dock setting persists across launches.
