# Pointer UI Design System

A product/UI plan for making Pointer feel like an ambient desktop companion: fast, contextual, trustworthy, and delightful without stealing focus.

Pointer is not a generic chatbot. It is a **screen-aware AI sidecar**: select text or a screen region, invoke Pointer, get help in a floating panel that understands what you were looking at.

## Design Documents

| Document | Purpose |
|---|---|
| [`01-product-ux-plan.md`](01-product-ux-plan.md) | Product UX direction, design principles, user journeys, engagement model |
| [`02-design-system.md`](02-design-system.md) | Brand personality, color, typography, spacing, depth, motion, accessibility |
| [`03-component-library.md`](03-component-library.md) | Concrete panel components and states to implement |
| [`04-interaction-flows.md`](04-interaction-flows.md) | Invocation, processing, response, follow-up, replay, error flows |
| [`05-implementation-roadmap.md`](05-implementation-roadmap.md) | Practical phases mapped to current Tauri/HTML architecture |

## North Star

> Pointer should feel like a smart lens attached to your cursor — present when needed, invisible when not.

## UI Experience Summary

```txt
Select anything → Hotkey → Panel blooms near context → AI answers → follow-up without switching apps
```

The UI must optimize for:

1. **Instant confidence** — user immediately knows Pointer captured the right thing.
2. **Low interruption** — panel appears beside work, not on top of it.
3. **Conversation continuity** — follow-ups feel natural and persistent.
4. **Context transparency** — always show what was captured and from where.
5. **Trust and reversibility** — screenshots, actions, and provider calls are visible and controllable.

## Current Product Surface

Current implementation already supports the foundation:

- Tauri floating panel: `src/index.html`, `src/main.tsx`, `src/panel/*`, `src-tauri/src/lib.rs`
- React panel shell: `src/panel/PanelApp.tsx`, `src/panel/useDrawerHtml.ts`, `src/panel/styles.css`
- Drawer agent: `src/agent/pointer-drawer.js`
- File IPC compatibility payload: `~/.pointer/drawer/drawer.html`
- Desktop context: `src/mcp/desktop/index.js`
- Hotkeys/services: `scripts/install.sh`, `scripts/install-hotkeys.sh`

This design system keeps the same architecture and upgrades the visible experience.
