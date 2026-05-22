# Provider Scaffold

> Pointer is a context pipe + visual shell. It does zero AI. The provider is whatever AI backend you attach.
>
> This document defines how to attach any provider — opencode, Claude Code, Codex, Cursor, or a custom MCP client.

---

## Core Principle

Pointer captures context (text, region, cursor, active app) and pipes it to a provider. The provider does the AI. Pointer renders the provider's output.

```
User selects on screen → Pointer captures context → pipes to provider → provider thinks → Pointer renders output
```

Pointer does not:
- Run an LLM
- Manage API keys
- Store conversations long-term
- Make decisions about what to say

---

## Provider Interface

Every provider must implement a single interface: **stdin/stdout text protocol**.

```javascript
interface Provider {
  // How to spawn the process
  command: string;           // e.g. "opencode", "claude", "codex"
  args: string[];            // e.g. ["pointer", "-p"], [], ["-p"]
  
  // How the provider runs
  type: "cli" | "cli-session" | "browser" | "mcp-client" | "api";

  // How context is delivered
  contextDelivery: "stdin" | "arg" | "mcp_tool" | "browser_url" | "browser_automation" | "clipboard" | "file";

  // Browser-specific config (only for type: "browser")
  url?: string;               // e.g. "https://chatgpt.com"
  cookieDomains?: string[];   // domains to share cookies from
  contextInjection?: "prefill_url" | "automation" | "bookmarklet" | "clipboard";
  
  // Does this provider support interactive sessions?
  sessionCapable: boolean;   // can it stay alive for follow-ups?
  readySignal: string;       // prompt character: "▶ " or "> "
  
  // Optional: does the provider need a system prompt injection?
  systemPrompt?: string;     // injected as first message
  
  // Built-in capabilities (provider has these, no extension needed)
  builtinTools: string[];    // e.g. ["terminal", "git", "browser"]
}
```

### Context Delivery Methods

| Method | How it works | Providers |
|---|---|---|
| **stdin** | Context + user query written to provider's stdin as text | Claude Code, Codex (terminal) |
| **arg** | Context + user query passed as CLI argument | opencode (`opencode pointer "query"`) |
| **mcp_tool** | Context delivered via MCP tool call (Pointer is the MCP server) | Any MCP client |
| **browser_url** | Context injected as URL query param to provider's web UI | ChatGPT, Claude.ai, Gemini |
| **browser_automation** | Playwright/CDP types context into the web UI's chat input | ChatGPT, Claude.ai, Gemini |
| **clipboard** | Context written to clipboard with a toast — user pastes into AI tab | Any web provider (manual) |
| **file** | Context written to temp file, file path passed to provider | Custom scripts |

---

## Provider Types

### Type 1: CLI — One-shot (stateless)

Provider accepts a query and returns a response, then exits.

```mermaid
flowchart LR
    A[Pointer] -->|spawns| B[Provider CLI]
    B -->|stdin: context + query| C[AI]
    C -->|stdout: response| B
    B -->|exits| A
    A -->|renders| D[Drawer / Terminal / Clipboard]
```

**Examples:** opencode, Claude Code with `-p`, Codex with `-p`

**Configuration:**
```json
{
  "provider": {
    "type": "cli",
    "command": "opencode",
    "args": ["pointer"],
    "contextDelivery": "arg",
    "sessionCapable": false
  }
}
```

### Type 2: CLI — Session (stateful)

Provider starts in interactive mode and stays alive for multiple turns.

```mermaid
flowchart LR
    A[Pointer] -->|spawns| B[Provider CLI]
    B -->|waits| C["Prompt character: '▶ '"]
    A -->|turn 1: stdin → context + query| B
    B -->|stdout → response| A
    A -->|turn 2: stdin → follow-up| B
    B -->|stdout → response| A
    A -->|close panel → kill| B
```

**Examples:** Claude Code (no flags), Codex (no flags), opencode with session support

**Configuration:**
```json
{
  "provider": {
    "type": "cli-session",
    "command": "claude",
    "args": [],
    "contextDelivery": "stdin",
    "sessionCapable": true,
    "readySignal": "> "
  }
}
```

### Type 3: MCP Client

Pointer is the MCP **server** (Desktop Service). The provider is any MCP client that connects to it.

```mermaid
flowchart LR
    A[Provider<br/>MCP Client] -->|connects to| B[Pointer<br/>Desktop Service]
    B -->|tool result: context| A
    A -->|AI response| C[User]
    C -->|visual shell| A
    A -->|select context| B
```

**Examples:** Cursor, any IDE with MCP support, custom MCP clients

**Configuration:**
```json
{
  "provider": {
    "type": "mcp-client",
    "configFile": "/path/to/opencode.json",
    "sessionCapable": true
  }
}
```

### Type 4: Browser-based (Shared Cookies)

Pointer opens the provider's web UI (ChatGPT, Claude.ai, Gemini) in the user's default browser using their existing login session. Context is injected into the page via URL parameters or browser automation.

```mermaid
flowchart LR
    A[Pointer] -->|opens browser| B[Provider Web UI]
    A -->|injects cookies| B
    A -->|context via URL/automation| B
    B -->|user's existing session| C[AI]
    C -->|response in browser tab| D[User]
```

**Why shared cookies matters:** The browser has the user's existing login. This means:
- All custom instructions and saved preferences are active
- Conversation history is preserved in the provider's own UI
- Knowledge bases, GPTs, projects are available
- Billing/quotas are already configured
- No CLI installation or API key setup needed

**Context injection methods (in priority order):**

| Method | How | Providers |
|---|---|---|
| **Prefill URL** | Append `?q=context` or `?prompt=context` to the chat URL | Some providers support query params |
| **Browser automation** | Use Playwright/CDP to type context into the chat input field | All providers (but requires Node deps) |
| **Bookmarklet** | User clicks a bookmark that reads URL params and fills the input | All providers (needs user setup) |
| **Copy-paste** | Pointer writes context to clipboard and shows a toast — user pastes into the chat | Zero code, but manual |

**Configuration:**
```json
{
  "provider": {
    "type": "browser",
    "url": "https://chatgpt.com",
    "contextInjection": "prefill_url" | "automation" | "bookmarklet" | "clipboard",
    "cookieDomains": ["chatgpt.com", "openai.com"],
    "sessionCapable": true
  }
}
```

**Verdict:** This is the primary path for ChatGPT (no CLI) and Claude.ai web (when the user prefers the web UI over the CLI). For CLI providers (opencode, Claude Code, Codex), the terminal approach is faster and more automatable.

---

### Type 5: Custom (HTTP API)

Pointer makes HTTP requests directly to an AI provider's API. Rarely needed — only if no CLI, browser, or MCP client exists.

**Configuration:**
```json
{
  "provider": {
    "type": "api",
    "endpoint": "https://api.openai.com/v1/chat/completions",
    "model": "gpt-4o",
    "apiKeyEnv": "OPENAI_API_KEY"
  }
}
```

---

## Provider Registry (Proposed Schema)

This registry would live in a Pointer config file (separate from `opencode.json`, which uses MCP/agents format). The exact config format depends on the provider abstraction layer (see Implementation below).

```jsonc
{
  "providers": {
    // Default provider — used by all hotkeys unless overridden
    "default": {
      "type": "cli",
      "command": "opencode",
      "args": ["pointer"],
      "contextDelivery": "arg",
      "sessionCapable": false
    },

    // Named providers — referenceable by mode
    "claude": {
      "type": "cli-session",
      "command": "claude",
      "args": [],
      "contextDelivery": "stdin",
      "sessionCapable": true,
      "readySignal": "> "
    },
    "codex": {
      "type": "cli-session",
      "command": "codex",
      "args": [],
      "contextDelivery": "stdin",
      "sessionCapable": true,
      "readySignal": "Ready"
    },
    "opencode": {
      "type": "cli",
      "command": "opencode",
      "args": ["pointer"],
      "contextDelivery": "arg",
      "sessionCapable": false
    }
  }
}
```

### Mode → Provider binding

Each mode can specify which provider to use:

```jsonc
{
  "modes": {
    "drawer": {
      "provider": "default"
    },
    "drawer-codex": {
      "provider": "codex"
    },
    "clipboard": {
      "provider": "default"
    }
  }
}
```

---

## Adding a New Provider

To add a new provider, add an entry to the `providers` object in `opencode.json`.

### Checklist

1. **What is the CLI command to run the provider?**
   - `opencode pointer "query"` → command: `opencode`, args: `["pointer"]`
   - `claude -p "query"` → command: `claude`, args: `["-p"]`
   - `codex "query"` → command: `codex`, args: `[]`

2. **Does it support interactive sessions?**
   - If yes: set `sessionCapable: true`, provide `readySignal`
   - If no: set `sessionCapable: false`

3. **How does it receive context?**
   - stdin: pipe context to its stdin
   - arg: pass as command-line argument
   - mcp_tool: configure it as an MCP client
   - file: write to temp file, pass path as arg

4. **What built-in tools does it have?**
   - Most providers have terminal, git, browser built in
   - Set `builtinTools` to avoid enabling redundant Pointer extensions
   - Pointer extensions enabled by default: empty (all optional)

5. **Does it need a system prompt?**
   - Some providers benefit from: "You are a context-aware assistant. The user has selected content from their screen. Analyze it and respond helpfully."
   - Set `systemPrompt` if needed

### Template

```json
{
  "providers": {
    "my-provider": {
      "type": "cli" | "cli-session" | "browser" | "mcp-client" | "api",
      "command": "my-ai",
      "args": [],
      "contextDelivery": "stdin" | "arg" | "mcp_tool" | "file",
      "sessionCapable": true | false,
      "readySignal": "▶ ",
      "systemPrompt": "You are...",
      "builtinTools": ["terminal", "git", "browser"]
    }
  }
}
```

---

## Provider Capabilities

| Provider | Type | Session | Context Delivery | Built-in Tools |
|---|---|---|---|---|---|
| opencode | CLI (arg) | ❌ | arg | terminal, git, browser, filesystem, cloud |
| Claude Code | CLI (stdin) | ✅ | stdin | terminal, git, browser, filesystem |
| Codex | CLI (stdin) | ✅ | stdin | terminal, git, filesystem |
| Cursor | MCP client | ✅ | MCP tool | terminal, git, browser |
| **ChatGPT web** | **Browser** | **✅** | **URL prefill / automation** | **None (all web UI features)** |
| **Claude.ai web** | **Browser** | **✅** | **URL prefill / automation** | **None (projects, knowledge bases)** |
| **Gemini** | **Browser** | **✅** | **URL prefill / automation** | **None (Google ecosystem)** |
| Custom API | HTTP | N/A | HTTP body | None (configurable) |

### Why this matters for Pointer extensions

The extension system (`src/extensions/`) lets you enable capabilities your provider doesn't have built-in.

**Scenario A:** Your provider (Codex) has terminal and git built-in. You should **not** enable Pointer's terminal and git extensions — they'd be redundant and could conflict.

**Scenario B:** Your provider (custom API) has no built-in tools. You should enable all relevant Pointer extensions.

```jsonc
// opencode.json — per-provider extension opt-in
{
  "providers": {
    "codex": {
      "type": "cli-session",
      "command": "codex",
      "sessionCapable": true,
      "builtinTools": ["terminal", "git"]  // ← built-in, skip extensions
    },
    "my-api": {
      "type": "api",
      "endpoint": "...",
      "builtinTools": []  // ← no built-in tools, enable extensions
    }
  },
  "extensions": {
    "terminal": { "enabled": false },  // false for codex, true for my-api
    "git": { "enabled": false }
  }
}
```

---

## Implementation (Proposed)

The following is a design sketch for the provider abstraction layer. Not yet built — the current drawer spawns the provider inline. This refactors that logic into a reusable module.

### Provider Spawner

The core abstraction would live in `lib/provider-spawner.js`:

```javascript
// lib/provider-spawner.js
class ProviderSpawner {
  constructor(config) {
    this.config = config;
    this.process = null;
  }

  // Start the provider process
  start() {
    if (this.config.type === 'cli' || this.config.type === 'cli-session') {
      this.process = spawn(this.config.command, this.config.args, {
        stdio: ['pipe', 'pipe', 'pipe']
      });
    }
  }

  // Send context + user query to provider
  async send(context, userInput) {
    const message = this.formatMessage(context, userInput);
    
    if (this.config.contextDelivery === 'stdin') {
      this.process.stdin.write(message + '\n');
    } else if (this.config.contextDelivery === 'arg') {
      // Restart with new query as arg
      this.kill();
      this.process = spawn(this.config.command, [...this.config.args, message]);
    }

    return this.readResponse();
  }

  // Read response from provider
  readResponse() {
    return new Promise((resolve) => {
      let output = '';
      this.process.stdout.on('data', (chunk) => {
        output += chunk.toString();
        if (this.config.sessionCapable && this.isReadySignal(output)) {
          // Response is complete (back at prompt)
          resolve(this.stripPrompt(output));
        }
      });
      this.process.on('exit', () => {
        if (!this.config.sessionCapable) resolve(output);
      });
    });
  }

  isReadySignal(output) {
    return output.trim().endsWith(this.config.readySignal);
  }

  stripPrompt(output) {
    return output.replace(this.config.readySignal, '').trim();
  }

  formatMessage(context, userInput) {
    if (context) {
      return `[Context: ${context}]\n\n${userInput}`;
    }
    return userInput;
  }

  kill() {
    if (this.process) {
      this.process.kill();
      this.process = null;
    }
  }
}
```

### Mode → Provider Resolution

```javascript
// When a mode triggers, resolve its provider:
function getProviderForMode(modeName, config) {
  const modeConfig = config.modes[modeName];
  const providerName = modeConfig.provider || 'default';
  const providerConfig = config.providers[providerName];
  return new ProviderSpawner(providerConfig);
}

// Example:
// drawer → opencode (one-shot, no session)
// drawer-codex → codex (session-capable, uses stdin)
// clipboard → opencode (one-shot, writes to clipboard)
```

---

## Testing a Provider

Before building provider support into the drawer, verify the provider accepts piped input:

```bash
# Test 1: Does the provider accept input via stdin?
echo "hello" | opencode pointer          # opencode
echo "hello" | claude -p                 # Claude Code (stateless)
echo "hello" | claude                    # Claude Code (interactive — may hang)
echo "hello" | codex                     # Codex

# Test 2: Can the provider handle multi-turn via stdin?
{ echo "first message"; echo "second message"; } | codex

# Test 3: Does context injection work?
echo "[Context: cursor at line 42 of server.js]\nExplain this file" | opencode pointer
```

If none of these work for your provider, use the **file delivery method**: write context to a temp file and pass the path as an argument.

---

## Two Emulation Paths

```
                  ┌──────────────────────────────────────┐
                  │            Provider                   │
                  │                                       │
  ┌───────────────┴───────────────┐  ┌───────────────────┴─────────────┐
  │  Browser-based                │  │  Terminal-based                 │
  │                               │  │                                 │
  │  Opens provider's web UI      │  │  Spawns provider CLI            │
  │  Shared cookies → authed      │  │  Shared credentials → authed    │
  │  Context via URL/automation   │  │  Context via stdin/stdout pipe  │
  │  User sees familiar UI        │  │  Output in panel or terminal    │
  │                               │  │                                 │
  │  ChatGPT, Claude.ai, Gemini   │  │  opencode, Claude Code, Codex   │
  └───────────────────────────────┘  └─────────────────────────────────┘
```

**When to use which:**

| You have... | Use |
|---|---|
| opencode CLI installed | Terminal — faster, more automatable |
| Claude Code CLI installed | Terminal — stdin pipe for session |
| ChatGPT web account + no CLI | Browser — shared cookies, zero setup |
| Claude.ai web account + projects | Browser — your knowledge bases are active |
| Both available | Terminal for most, browser for second opinion or when you want the web UI |

---

## Summary

| Concept | What it means |
|---|---|
| **Provider interface** | AI CLI via stdin/stdout OR browser web UI via shared cookies |
| **Delivery methods** | stdin, arg, MCP tool, browser URL, browser automation, clipboard, file |
| **Session support** | Keep-alive for follow-ups (both terminal and browser) |
| **Two emulation paths** | Terminal (spawn+pipe) for CLIs, Browser (cookie+automation) for web UIs |
| **Built-in tools** | Providers list what they have; Pointer doesn't duplicate them |
| **Extension system** | Fill gaps when your provider has no terminal/git/browser |
| **No AI in Pointer** | Pointer captures context + renders or opens output. Provider does everything else. |
