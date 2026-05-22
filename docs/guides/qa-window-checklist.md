# Window Lifecycle QA Checklist

## Positioning

| # | Test Case | Expected | Result |
|---|---|---|---|
| 1 | Open panel in center of screen | Panel appears near cursor without covering content |
| 2 | Open panel near right edge | Panel appears LEFT of cursor (flips to stay on-screen) |
| 3 | Open panel near bottom edge | Panel appears above cursor (clamps to screen) |
| 4 | Multiple monitors | Panel opens on active monitor near cursor |

## Dock Modes (future — via settings)

| # | Test Case | Expected | Result |
|---|---|---|---|
| 5 | Set dock to Left | Panel opens anchored to left edge |
| 6 | Set dock to Right | Panel opens anchored to right edge |
| 7 | Set dock to Cursor | Panel follows cursor position |

## Duplicate Prevention

| # | Test Case | Expected | Result |
|---|---|---|---|
| 8 | Press hotkey twice rapidly | Only one panel window, focused on second press |
| 9 | Close panel → open again | New panel created (no duplicate check blocks legitimate reopen) |
| 10 | Launch panel while another instance is running | Existing window focused, no second window |

## Mini Mode

| # | Test Case | Expected | Result |
|---|---|---|---|
| 11 | Press `Esc` | Panel collapses to compact pill (180×48) |
| 12 | Press `Esc` again | Panel restores to full size (440×600) |
| 13 | Mini mode preserves state | After Esc → open in mini → Esc → restore, conversation is intact |

## Close Behavior

| # | Test Case | Expected | Result |
|---|---|---|---|
| 14 | `Cmd+W` closes panel | Panel closes cleanly, position saved in settings |
| 15 | Click close button in header | Panel closes, position saved |
| 16 | No zombie processes after close | `pgrep pointer-panel` returns empty |
