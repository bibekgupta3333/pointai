## Goal
- Migrate Pointer from **Tauri v2 + Rust** to **Electron + TypeScript monorepo** for faster iteration and cross-platform reach (macOS + Windows + Linux).
- Two-track: current Tauri build works through Phase 3; Electron is built alongside incrementally.

## Constraints & Preferences
- **No cloud** — fully local-only, same as today.
- **Two-track migration** — Tauri and Electron coexist during Phase 1-3. Only delete `src-tauri/` in Phase 4 after all 57 commands and 16 events are verified.
- **Monorepo layout**: pnpm workspaces + Turborepo with `apps/desktop` (Electron shell), `packages/backend` (main-process logic), `packages/renderer` (React frontend), `packages/shared` (IPC contracts).
- **Frontend untouched** — all 27 `src/panel/` components copy as-is. Only `invoke()`/`listen()` replaced with `window.electronAPI.*()` / `window.electronAPI.on()`.
- **fnm use 22** — required before every pnpm/npm/npx command.
- **Cross-platform**: macOS (AX/`osascript`), Windows (UIA/PowerShell), Linux (AT-SPI/`dbus`).

## Architecture

### Current (Tauri v2)
```
React Frontend (Vite)  ←IPC→  Rust Backend (57 commands, 16 events)
  src/panel/                    src-tauri/src/
```

### Target (Electron Monorepo)
```
packages/renderer/  ←IPC→  packages/backend/  ←→  apps/desktop/
  (React, same code)       (port of Rust logic)       (main.ts, preload.ts)
        ↑                          ↑
        └──── packages/shared ─────┘
              (IPC channels, types, events — single source of truth)
```

## Project Structure
```
apps/
  desktop/                     — Electron shell
    src/main.ts                — Main process entry
    src/preload.ts             — Context bridge (window.electronAPI)
    src/ipc-handlers.ts        — IPC handler registration
packages/
  backend/                     — Ported Rust logic
    src/storage.ts             — ~/.pointer/ layout
    src/settings.ts            — App settings JSON
    src/security.ts            — Redaction, path validation
    src/error.ts               — AppError
    src/context.ts             — Text/region capture, clipboard
    src/accessibility/         — AX/UIA/AT-SPI providers
    src/provider/              — LLM provider adapters
    src/session/               — Session CRUD
    src/suggestion/            — Suggestion computation
    src/agent/                 — Tool executor, approval
    src/voice/                 — TTS (say/SAPI/espeak), transcription
  renderer/                    — React frontend (copied from src/panel/)
    src/PanelApp.tsx
    src/components/
    src/hooks/
    src/lib/
    src/state.ts
    src/styles.css
  shared/                      — Single source of truth
    src/ipc-channels.ts        — All 57 IPC channel name constants
    src/events.ts              — All 16 event name constants
    src/ipc-payloads.ts        — Request/response payload types
    src/models.ts              — AppState, SessionStatus, ContextInfo, etc.
src/                           — Current Tauri frontend + MCP tools (STABLE)
  panel/                       — Tauri React frontend (to be copied into packages/renderer)
  mcp/desktop/index.js         — Desktop Service (10 MCP tools)
  agent/                       — CLI agents (pointer.js, pointer-drawer.js, etc.)
  extensions/                  — Optional MCP extensions
src-tauri/                     — Current Rust backend (to be DELETED in Phase 4)
docs/
  migration-tauri-to-electron.md  — 1568-line migration plan
```

## Progress
### Done
- **Migration plan**: `docs/migration-tauri-to-electron.md` covers all 57 commands, 16 events, 4 states, full cross-platform matrix, monorepo layout, CI/CD, 8-week timeline.
- **Monorepo design**: `pnpm workspace` + `turbo.json` with `packages/shared` as single source of truth for IPC.
- **Cross-platform matrix**: macOS (AX + osascript), Windows (UIA + PowerShell), Linux (AT-SPI + dbus) — all accounted for.
- **CI/CD design**: GitHub Actions release workflow builds 4 targets (macOS arm64/x64, Windows x64, Linux x64) with platform-conditional signing.
- **Existing codebase stable**: All Tauri v2 code in `src/` and `src-tauri/` works and is untouched.
- **Phase 0 complete**: pnpm monorepo scaffolded with 4 packages, `packages/shared/` populated with all 57 IPC channels + 16 events + payload types + models, `packages/renderer/` frontend copied from `src/panel/` with types migrated to `@pointer/shared`, `apps/desktop/` Electron stubs. Turbo pipeline configured. All typecheck + build checks pass.

### Pending
- **Phase 1**: Electron shell (`apps/desktop/`), preload bridge, core IPC handlers, settings, storage, sessions.
- **Phase 2**: Provider system + AI chat port (6 LLM providers, streaming, prompt building).
- **Phase 3**: Cross-platform native features (accessibility, mouse, voice, suggestions, agent executor).
- **Phase 4**: Production build, code signing, auto-update, delete `src-tauri/`, CI/CD.

### Blocked
- (none)

## Key Decisions
- **Tauri → Electron**: Rust complexity of 57 commands + 16 events outweighs binary size benefit. Electron gives same-language frontend+backend, mature window API, and 3x faster dev iteration.
- **Monorepo**: pnpm workspaces + Turborepo for clean package boundaries, shared IPC types, cached builds, independent testing.
- **packages/shared as single source of truth**: Both backend and renderer import channel names + payload types from one package. Catches IPC mismatches at compile time.
- **Incremental migration**: Electron built alongside Tauri. Frontend copies as-is. No rewrite risk.
- **Cross-platform by design**: All native features start with OS-agnostic tools (robotjs, osascript/powershell/dbus), optimize with native addons only if needed.
- **fnm use 22 required**: All build/test/lint commands must be prefixed with `fnm use 22` for Node 22 activation.
- **File-based IPC stays**: Agent-to-panel communication still uses `~/.pointer/drawer/last-result.json` polling (not affected by Electron migration).
- **MCP tools stay**: `src/mcp/desktop/` and `src/extensions/` are independent of the panel framework and remain unchanged.

## Next Steps
1. Review and finalize `docs/migration-tauri-to-electron.md`
2. Begin **Phase 0**: `pnpm init`, wire `turbo.json`, scaffold `packages/shared` with IPC type constants, run `pnpm turbo run typecheck` across the workspace
3. Phase 1: `apps/desktop/` with Electron shell, preload bridge, storage/settings/session IPC handlers
4. Continue through Phases 2-4 incrementally

## Relevant Files
- `docs/migration-tauri-to-electron.md` — complete migration plan (source of truth)
- `opencode.json` — agent config
- `.opencode/skills/pointer-panel/SKILL.md` — panel app details
- `.opencode/skills/pointer-extensions/SKILL.md` — MCP tools and extensions
- `src/mcp/desktop/index.js` — 10 MCP tools (unchanged by migration)
- `src/agent/pointer-drawer.js` — main CLI agent (unchanged)
- `src/agent/pointer.js` — standalone CLI agent (unchanged)
- `src/panel/` — current React frontend (to be copied to `packages/renderer/`)
- `src-tauri/src/` — current Rust backend (to be ported to `packages/backend/`)
