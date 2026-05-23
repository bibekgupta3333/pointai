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
├── architecture/             # system architecture reference
└── design/                   # design system reference
```

## Start Here

| If you want to... | Read |
|---|---|
| Understand the product | [`guides/why-pointer-exists.md`](guides/why-pointer-exists.md) |
| Understand how it works | [`guides/how-it-works.md`](guides/how-it-works.md) |
| Run manual tests | [`manual-testing.md`](manual-testing.md) |

## Guides

| Doc | What it covers |
|---|---|
| [`guides/why-pointer-exists.md`](guides/why-pointer-exists.md) | Motivation, problem, audience, value proposition |
| [`guides/how-it-works.md`](guides/how-it-works.md) | Architecture overview, tools, safety model, project structure |

## Architecture

| Doc | What it covers |
|---|---|
| [`architecture/backend-tauri/01-backend-architecture.md`](architecture/backend-tauri/01-backend-architecture.md) | Backend modules, responsibilities, state machine |

## Design

| Doc | What it covers |
|---|---|
| [`design/ui/02-design-system.md`](design/ui/02-design-system.md) | Tokens, color, typography, spacing, motion, accessibility |

## Testing

| Doc | What it covers |
|---|---|
| [`manual-testing.md`](manual-testing.md) | Manual testing checklist |
