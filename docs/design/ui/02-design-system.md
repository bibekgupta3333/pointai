# 02 — Design System

## Brand Name in UI

Use **Pointer** as the product label. Avoid “Pointer Agent” inside the panel except in settings/docs.

## Visual Concept

**Ambient glass sidecar** — a light-catching floating object that feels native to macOS but has a distinct intelligent glow.

## Design Tokens

### Color Roles

Pointer should support dark-first UI, with future light mode support.

#### Dark Theme

| Token | Value | Usage |
|---|---:|---|
| `--bg-page` | `transparent` | Tauri window background |
| `--surface-panel` | `rgba(18, 20, 28, 0.82)` | Main glass panel |
| `--surface-raised` | `rgba(31, 34, 46, 0.78)` | Cards, context blocks |
| `--surface-subtle` | `rgba(255, 255, 255, 0.055)` | Input, hover |
| `--border-soft` | `rgba(255, 255, 255, 0.10)` | Panel border |
| `--border-focus` | `rgba(124, 124, 255, 0.75)` | Focus ring |
| `--text-primary` | `#F4F6FB` | Main text |
| `--text-secondary` | `#B8BECC` | Body/supporting text |
| `--text-muted` | `#7E8798` | Metadata |
| `--accent` | `#7C7CFF` | Pointer identity |
| `--accent-2` | `#5BE7C4` | Success/ready accent |
| `--warning` | `#FFB86B` | Processing/caution |
| `--danger` | `#FF6B7A` | Errors |
| `--code-bg` | `rgba(6, 8, 14, 0.58)` | Code blocks |

#### State Colors

| State | Accent | Meaning |
|---|---|---|
| Idle | `#7C7CFF` | Ready / brand |
| Capturing | `#A78BFA` | Reading context |
| Thinking | `#FFB86B` | Provider running |
| Complete | `#5BE7C4` | Response ready |
| Error | `#FF6B7A` | Recoverable issue |
| Privacy | `#38BDF8` | Local/safe indicator |

### Gradients

Use gradients subtly as light, not decoration.

```css
--gradient-accent: linear-gradient(135deg, #7C7CFF 0%, #5BE7C4 100%);
--gradient-thinking: linear-gradient(135deg, #FFB86B 0%, #FF7A90 100%);
--gradient-surface: linear-gradient(180deg, rgba(255,255,255,0.08), rgba(255,255,255,0.025));
```

### Typography

Use system fonts for native feel.

| Role | Font | Size | Weight | Line Height |
|---|---|---:|---:|---:|
| Panel title | `-apple-system, BlinkMacSystemFont, Segoe UI` | 13px | 650 | 18px |
| Body | system sans | 13px | 400 | 19px |
| Small metadata | system sans | 11px | 500 | 15px |
| Input | system sans | 13px | 400 | 18px |
| Code | `SF Mono, Cascadia Code, Menlo, monospace` | 12px | 400 | 18px |
| Command/code label | mono | 11px | 600 | 15px |

### Spacing

Use a compact 4px grid.

| Token | Value | Usage |
|---|---:|---|
| `--space-1` | 4px | tight gaps |
| `--space-2` | 8px | chip padding/gaps |
| `--space-3` | 12px | card padding |
| `--space-4` | 16px | panel padding |
| `--space-5` | 20px | section gaps |
| `--space-6` | 24px | large separations |

### Radius

| Token | Value | Usage |
|---|---:|---|
| `--radius-xs` | 6px | chips |
| `--radius-sm` | 8px | buttons/input |
| `--radius-md` | 12px | cards |
| `--radius-lg` | 18px | main panel |
| `--radius-pill` | 999px | status pills |

### Depth

```css
--shadow-panel: 0 24px 80px rgba(0,0,0,0.42), 0 8px 24px rgba(0,0,0,0.28);
--shadow-glow: 0 0 0 1px rgba(124,124,255,0.18), 0 0 36px rgba(124,124,255,0.18);
--shadow-ready: 0 0 0 1px rgba(91,231,196,0.20), 0 0 36px rgba(91,231,196,0.16);
```

## Motion System

Motion should communicate state and spatial continuity.

| Motion | Duration | Easing | Usage |
|---|---:|---|---|
| Panel bloom | 180ms | `cubic-bezier(.2,.8,.2,1)` | Open panel |
| Content fade | 140ms | ease-out | File reload/result update |
| Dock slide | 220ms | spring-like | Dock/undock |
| Status pulse | 1200ms | ease-in-out infinite | Thinking state only |
| Copy success | 450ms | ease-out | Button checkmark |
| Error shake | 220ms | ease-in-out | Critical recoverable error |

### Motion Rules

- Respect `prefers-reduced-motion`.
- Never animate long text layout dramatically.
- Use pulse only while work is happening.
- Completion should feel like a soft arrival, not a celebration modal.

## Iconography

Use simple line icons or emoji only as temporary implementation. Preferred semantic icons:

| Concept | Icon Direction |
|---|---|
| Pointer | small cursor/arrow glyph |
| Text capture | text selection brackets |
| Region capture | crop corners |
| Provider | small plug/spark |
| Local storage | shield/disk |
| Copy | overlapping rectangles |
| Replay | counter-clockwise arrow |
| Dock | side panel glyph |
| Error | warning triangle |

## Accessibility

Minimum accessibility requirements:

- 4.5:1 contrast for body text.
- Visible focus states for input and buttons.
- Keyboard reachable: close, input, send, copy, suggestions.
- Reduced motion support.
- Text remains readable at 125–150% OS scaling.
- No status indicated by color only; pair color with label/icon.

## CSS Starter Tokens

```css
:root {
  color-scheme: dark;
  --bg-page: transparent;
  --surface-panel: rgba(18, 20, 28, 0.82);
  --surface-raised: rgba(31, 34, 46, 0.78);
  --surface-subtle: rgba(255,255,255,0.055);
  --border-soft: rgba(255,255,255,0.10);
  --border-focus: rgba(124,124,255,0.75);
  --text-primary: #F4F6FB;
  --text-secondary: #B8BECC;
  --text-muted: #7E8798;
  --accent: #7C7CFF;
  --accent-2: #5BE7C4;
  --warning: #FFB86B;
  --danger: #FF6B7A;
  --radius-lg: 18px;
  --shadow-panel: 0 24px 80px rgba(0,0,0,0.42), 0 8px 24px rgba(0,0,0,0.28);
}
```
