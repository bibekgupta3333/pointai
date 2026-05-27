# Changelog

## [0.2.0] — 2026-05-26

### Migration: Tauri v2 → Electron

Complete rewrite of the desktop shell from Rust/Tauri to Electron/TypeScript.

#### Added
- Monorepo structure: `apps/desktop/`, `packages/backend/`, `packages/renderer/`, `packages/shared/`
- Turborepo task orchestration with parallel builds and caching
- `packages/shared/` — shared types, IPC channels (57), events (18), payloads
- `packages/backend/` — all core logic in TypeScript:
  - Provider system (OpenAI, Anthropic, Google, OpenRouter, OpenCode, Codex)
  - Session management with persistence
  - Context capture (text, clipboard, region screenshots)
  - Prompt building with truncation
  - Security redaction engine
  - Credential management via keytar
  - Settings via electron-store
- `apps/desktop/` — Electron shell:
  - Main process with all 57 IPC handlers
  - Context bridge (preload) exposing `window.electronAPI`
  - Window management (main/mini/toggle/dock positioning)
  - Global shortcut (Alt+Space)
  - Content Security Policy

#### Changed
- Frontend (`packages/renderer/`) — same React components, now imports from `@pointer/shared`
- Build system: Vite → Vite + Turborepo + pnpm workspaces
- IPC: `@tauri-apps/api` invoke/listen → `window.electronAPI` bridge

#### Removed
- `src-tauri/` — Rust source, Cargo, Tauri config
- `@tauri-apps/api` and `@tauri-apps/cli` dependencies

## [0.1.0] — Initial release (Tauri v2)
