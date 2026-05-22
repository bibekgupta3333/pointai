# 05 — UI Implementation Roadmap

This roadmap maps the design system to the current React + Tauri panel architecture.

## Current Frontend Architecture

Pointer now uses a React panel shell compiled by Vite:

```txt
src/
├── index.html              # mounts React root
├── main.tsx                # React entrypoint
└── panel/
    ├── PanelApp.tsx        # panel shell
    ├── useDrawerHtml.ts    # compatibility polling hook
    └── styles.css          # panel styling/design tokens
```

The compatibility data path is still:

```txt
~/.pointer/drawer/drawer.html
```

`src/agent/pointer-drawer.js` writes HTML to that file. The React panel currently reads it and renders it as a compatibility payload. This keeps the existing flow working while we migrate to structured state.

## Architecture Evolution

### Stage A — React Shell + HTML Compatibility

Status: **started**.

The React app owns the panel shell, empty state, boot errors, polling lifecycle, and future component tree. The drawer HTML remains the content payload.

Implemented pieces:

- React/Vite entrypoint
- `PanelApp.tsx`
- `useDrawerHtml.ts`
- shared panel CSS
- Vite React plugin

Remaining tasks:

- move generated full HTML documents toward inner panel fragments
- add better error/empty/loading states
- add context-aware suggestions

### Stage B — Structured Drawer Payload

Write JSON alongside HTML:

```txt
~/.pointer/drawer/drawer.json
```

The React app should prefer `drawer.json` and use `drawer.html` only as fallback.

Suggested schema:

```json
{
  "version": 1,
  "state": "thinking | complete | error | replay",
  "provider": "opencode",
  "mode": "text | region | replay",
  "context": {
    "activeApp": "Chrome",
    "cursorX": 842,
    "cursorY": 533,
    "selectedText": "...",
    "regionPath": "/tmp/...png",
    "capturedAt": "2026-05-21T..."
  },
  "messages": [
    { "role": "user", "content": "explain this" },
    { "role": "assistant", "content": "..." }
  ],
  "suggestions": ["Explain simply", "Give exact fix"],
  "error": null
}
```

### Stage C — Component Renderer

Create React components for the design system:

```txt
src/panel/components/
├── PointerHeader.tsx
├── ContextCard.tsx
├── StatusStrip.tsx
├── Conversation.tsx
├── SuggestedActions.tsx
├── Composer.tsx
├── ErrorCard.tsx
└── Footer.tsx
```

### Stage D — Tauri Events + Follow-ups

Replace polling with backend events once the Rust backend owns sessions and providers:

```txt
Tauri backend emits provider/context/session events
React panel updates local state
Composer invokes send_message
```

## Implementation Phases

### Phase 1 — React Shell Stabilization

Files:

- `src/main.tsx`
- `src/panel/PanelApp.tsx`
- `src/panel/useDrawerHtml.ts`
- `src/panel/styles.css`

Deliverables:

- React app boots reliably in Tauri
- compatibility `drawer.html` flow remains intact
- empty/error states exist
- TypeScript and Vite builds pass

Acceptance:

```bash
npm run typecheck
npm run panel:build
cd src-tauri && cargo check
```

### Phase 2 — Visual Refresh in React

Files:

- `src/panel/styles.css`
- `src/panel/components/*`

Deliverables:

- panel shell follows UI design tokens
- header/provider chip
- context card shell
- status strip
- polished empty/error states

Acceptance:

- user can identify what Pointer is doing before provider response arrives
- panel looks polished without relying on generated HTML styles

### Phase 3 — JSON Renderer

Files:

- `src/panel/state.ts`
- `src/panel/renderer.ts` or component tree
- `src/agent/pointer-drawer.js`

Deliverables:

- write `drawer.json`
- React renders structured session state
- `drawer.html` remains fallback

Acceptance:

- no large HTML templates are required for normal panel rendering
- provider output is escaped/sanitized before rendering

### Phase 4 — Engagement Layer

Deliverables:

- deterministic suggested actions
- context-aware action sets
- copy buttons
- replay/new capture panel actions

Acceptance:

- every result offers useful next actions
- selected text, code, error, message, and region contexts get different suggestions

### Phase 5 — Composer and Follow-ups

Deliverables:

- composer component
- `Enter` sends, `Shift+Enter` newline
- suggestions can send follow-up prompts
- message history persists

Acceptance:

- user can continue conversation without rerunning hotkey
- replay restores the full conversation

## Important Notes

- JSX/TSX is not run directly by the Tauri webview. Vite compiles React/TSX into JavaScript.
- Raw HTML injection is a temporary compatibility bridge only.
- The target UI should render structured JSON and sanitized markdown.
- Keep `drawer.html` fallback until Tauri backend/session/provider migration is complete.
