# Pointer Documentation

Pointer is not an AI. It is a **desktop context pipe** + **visual shell** that sends what you are looking at to an attached AI provider such as opencode, Claude Code, or Codex.

## In 10 Seconds

```txt
See anything on screen → select/capture it → press hotkey → Pointer opens a floating panel → provider answers with context
```

## Quick Start

```bash
bash scripts/install.sh
node src/agent/pointer-drawer.js --text
node src/agent/pointer-drawer.js --region
```

Recommended global hotkeys:

| Service | Hotkey | What it does |
|---|---|---|
| Ask Pointer | `Option+Space` | Selected text/clipboard → floating Pointer panel |
| Capture Region | `Option+R` | Drag screen region → floating Pointer panel |

Replay, provider switching, and follow-ups should live inside the panel rather than consuming more global shortcuts.

## Documentation Map

```txt
docs/
├── README.md                 # this index
├── guides/                   # user/product guides
├── architecture/             # current system architecture and Tauri backend implementation
├── design/                   # product/UI design system
├── decisions/                # architecture decision records
└── planning/                 # active implementation tracking
```

## Start Here

| If you want to... | Read |
|---|---|
| Understand the product | [`guides/why-pointer-exists.md`](guides/why-pointer-exists.md) |
| Understand how it works | [`guides/how-it-works.md`](guides/how-it-works.md) |
| Use/install/invoke it | [`guides/how-to-invoke.md`](guides/how-to-invoke.md) |
| Understand best user behaviors | [`guides/user-behavior-patterns.md`](guides/user-behavior-patterns.md) |
| Attach AI providers | [`guides/provider-scaffold.md`](guides/provider-scaffold.md) |
| Understand current architecture | [`architecture/system-design-wbs.md`](architecture/system-design-wbs.md) |
| Implement the Tauri backend | [`architecture/backend-tauri/README.md`](architecture/backend-tauri/README.md) |
| Design/build the engaging UI | [`design/ui/README.md`](design/ui/README.md) |

## Guides

| Doc | What it covers |
|---|---|
| [`guides/why-pointer-exists.md`](guides/why-pointer-exists.md) | Motivation, problem, audience, value proposition |
| [`guides/how-it-works.md`](guides/how-it-works.md) | Architecture overview, tools, safety model, project structure |
| [`guides/how-to-invoke.md`](guides/how-to-invoke.md) | Hotkeys, right-click, CLI, drawer, replay, extension invocation |
| [`guides/user-behavior-patterns.md`](guides/user-behavior-patterns.md) | User behavior loops, micro-moments, and context-aware action suggestions |
| [`guides/provider-scaffold.md`](guides/provider-scaffold.md) | Provider abstraction for opencode, Claude Code, Codex, browser, API providers |

## Architecture

| Doc | What it covers |
|---|---|
| [`architecture/system-design-wbs.md`](architecture/system-design-wbs.md) | Current Tauri panel system design, file IPC, diagrams, WBS |
| [`architecture/backend-tauri/README.md`](architecture/backend-tauri/README.md) | Backend implementation index |
| [`architecture/backend-tauri/01-backend-architecture.md`](architecture/backend-tauri/01-backend-architecture.md) | Target backend modules, responsibilities, state machine |
| [`architecture/backend-tauri/02-tauri-command-api.md`](architecture/backend-tauri/02-tauri-command-api.md) | Tauri commands, events, payloads, error shapes |
| [`architecture/backend-tauri/03-window-lifecycle.md`](architecture/backend-tauri/03-window-lifecycle.md) | Window creation, positioning, docking, mini mode |
| [`architecture/backend-tauri/04-context-capture.md`](architecture/backend-tauri/04-context-capture.md) | Context capture strategy, permissions, privacy |
| [`architecture/backend-tauri/05-provider-runtime.md`](architecture/backend-tauri/05-provider-runtime.md) | Provider adapters, process execution, streaming, cancellation |
| [`architecture/backend-tauri/06-storage-ipc.md`](architecture/backend-tauri/06-storage-ipc.md) | Local session storage and file IPC migration |
| [`architecture/backend-tauri/07-security-permissions.md`](architecture/backend-tauri/07-security-permissions.md) | Tauri security, paths, CSP, provider allowlists |
| [`architecture/backend-tauri/08-testing-observability.md`](architecture/backend-tauri/08-testing-observability.md) | Tests, diagnostics, logging, verification gates |
| [`architecture/backend-tauri/09-implementation-roadmap.md`](architecture/backend-tauri/09-implementation-roadmap.md) | Step-by-step backend migration roadmap |

## Design

| Doc | What it covers |
|---|---|
| [`design/ui/README.md`](design/ui/README.md) | UI design system index and north star |
| [`design/ui/01-product-ux-plan.md`](design/ui/01-product-ux-plan.md) | Product UX direction and engagement model |
| [`design/ui/02-design-system.md`](design/ui/02-design-system.md) | Tokens, color, typography, spacing, motion, accessibility |
| [`design/ui/03-component-library.md`](design/ui/03-component-library.md) | Panel components and states |
| [`design/ui/04-interaction-flows.md`](design/ui/04-interaction-flows.md) | Text, region, replay, follow-up, error, docking flows |
| [`design/ui/05-implementation-roadmap.md`](design/ui/05-implementation-roadmap.md) | UI implementation roadmap |

## Decisions

| Doc | Verdict |
|---|---|
| [`decisions/swift-vs-tauri-comparison.md`](decisions/swift-vs-tauri-comparison.md) | Tauri wins for cross-platform + dev tooling |
| [`decisions/three-blind-spots.md`](decisions/three-blind-spots.md) | Tool architecture, privacy moat, AI pointing back at screen |

## Planning

| Doc/Script | What it covers |
|---|---|
| [`planning/tauri-backend-ui-tracking.md`](planning/tauri-backend-ui-tracking.md) | Live tracker for Tauri backend + engaging UI implementation |
| [`../scripts/phase.sh`](../scripts/phase.sh) | Phase workflow orchestrator |
| [`../scripts/verify-panel.sh`](../scripts/verify-panel.sh) | Verification gates |

## Current Status

Docs are organized by purpose:

- **Guides** = user/product understanding
- **Architecture** = current and target system implementation
- **Design** = engaging UI design system
- **Decisions** = accepted architecture/product decisions
- **Planning** = active implementation tracking
