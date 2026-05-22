# Pointer Extensions

Pointer's core is **Desktop Service** (cursor context, selected text, screen regions) + **Conversation Panel**. Everything else is an optional extension.

## Built-in Extensions

These ship with Pointer but are disabled by default. Enable them if your provider doesn't have built-in support.

| Extension | MCP Server | Provider built-in? | Enable if... |
|---|---|---|---|
| Terminal | `extensions/terminal/index.js` | opencode, Claude Code, Codex | you want Pointer's safety-blocked version |
| Browser | `extensions/browser/index.js` | opencode | you use Claude Code or Cursor |
| Git | `extensions/git/index.js` | opencode, Claude Code | you use Codex or Cursor |
| Cloud (AWS/kubectl) | `extensions/cloud/index.js` | None | you need AWS/K8s context |
| Filesystem | `@modelcontextprotocol/server-filesystem` | opencode, Claude Code | you use Codex or Cursor |

## Enabling an Extension

```json
// In opencode.json:
{
  "mcp": {
    "terminal": {
      "type": "local",
      "command": ["node", "extensions/terminal/index.js"],
      "enabled": true
    }
  }
}
```

For other MCP clients (Claude Code, Cursor), add the config to their respective config files.

## Creating Your Own Extension

An extension is just an MCP server. Any MCP-compatible tool works.

```json
{
  "mcp": {
    "my-extension": {
      "type": "local",
      "command": ["node", "path/to/your-server.js"],
      "enabled": true
    }
  }
}
```

### Recommended Structure

```
extensions/
├── README.md
├── manifest.json           ← registry of available extensions
└── your-extension/
    ├── index.js            ← MCP server entry
    ├── package.json
    └── README.md
```

### Requirements

- Speak MCP (JSON-RPC 2.0 over stdio)
- Declare risk level (L0–L4) for each tool
- Declare required permissions (shell, network, filesystem)
- Server must be self-contained (no external daemon or ports)
