# 05 — Provider Runtime

## Goal

Run external AI providers reliably from the Tauri backend while keeping Pointer provider-agnostic.

Pointer should not implement AI. It should:

1. Build context-aware prompts.
2. Spawn configured provider.
3. Stream or collect provider output.
4. Normalize errors.
5. Persist conversation state.

## Provider Types

| Type | Examples | Backend Strategy |
|---|---|---|
| one-shot CLI | `opencode run`, `codex -p` | spawn process, collect stdout/stderr |
| session CLI | `claude`, future opencode session | spawn long-lived process, pipe stdin/stdout |
| MCP client | opencode with Pointer MCP | expose context tools, no direct AI call |
| browser provider | ChatGPT/Claude web | future automation/browser handoff |

## Provider Adapter Interface

Conceptual Rust trait:

```rust
#[async_trait]
pub trait ProviderAdapter {
    fn id(&self) -> &'static str;
    fn label(&self) -> &'static str;
    fn detect(&self) -> ProviderStatus;
    fn supports_images(&self) -> bool;
    fn supports_sessions(&self) -> bool;

    async fn send(&self, request: ProviderRequest) -> Result<ProviderResponse, AppError>;
    async fn stream(&self, request: ProviderRequest, tx: EventSender) -> Result<(), AppError>;
}
```

## Provider Request Schema

```json
{
  "sessionId": "ses_...",
  "providerId": "opencode",
  "prompt": "explain this",
  "context": {
    "activeApp": "Chrome",
    "selectedText": "...",
    "regionPath": null
  },
  "messages": [
    { "role": "user", "content": "explain this" }
  ],
  "options": {
    "timeoutMs": 120000,
    "maxContextChars": 12000
  }
}
```

## Prompt Builder

Prompt construction should be centralized.

Template:

```txt
You are Pointer, a desktop context-aware assistant.

Context:
- App: {activeApp}
- Cursor: {cursorX}, {cursorY}
- Capture source: {source}
- Selected text:
{selectedText}

User request:
{message}

Answer concisely. If this is an error, explain cause and next steps.
```

For region capture:

```txt
Context:
- App: {activeApp}
- Screenshot path: {regionPath}

User request:
{message}
```

If provider does not support images, explicitly add:

```txt
Note: A screenshot was captured at {regionPath}, but this provider adapter does not yet attach image bytes. Ask the user to use an image-capable provider for visual analysis.
```

## Process Management

### One-shot CLI Flow

```txt
build prompt
  ↓
spawn provider with args
  ↓
collect stdout/stderr with timeout
  ↓
parse result
  ↓
emit done or error
```

### Streaming Flow

```txt
spawn provider
  ↓
read stdout line/chunk
  ↓
emit provider-chunk event
  ↓
append to message buffer
  ↓
on exit, emit provider-done
```

## Timeout and Cancellation

Defaults:

| Operation | Timeout |
|---|---:|
| provider detection | 3s |
| one-shot answer | 120s |
| first token/chunk | 30s |
| graceful cancel | 2s |

Cancel behavior:

1. send interrupt/kill child process
2. mark assistant message as cancelled
3. preserve partial output if useful
4. emit `provider-error` with `CANCELLED_BY_USER`

## Provider Detection

Detect with PATH lookup:

```txt
which opencode
which codex
which claude
```

Status should include:

- installed/available
- command path
- version if cheap to query
- capabilities
- known invocation style

## Error Normalization

| Raw Failure | Normalized Code | UI Message |
|---|---|---|
| command not found | `PROVIDER_NOT_FOUND` | Provider is not installed or not in PATH |
| timeout | `PROVIDER_TIMEOUT` | Provider took too long |
| non-zero exit | `PROVIDER_EXIT_FAILED` | Provider returned an error |
| no output | `PROVIDER_EMPTY_RESPONSE` | Provider returned no response |
| image unsupported | `PROVIDER_IMAGE_UNSUPPORTED` | This provider cannot analyze screenshots yet |

## Provider Configuration

Store in:

```txt
~/.pointer/settings.json
```

Example:

```json
{
  "activeProvider": "opencode",
  "providers": {
    "opencode": {
      "command": "opencode",
      "args": ["run"],
      "delivery": "arg",
      "timeoutMs": 120000
    },
    "codex": {
      "command": "codex",
      "args": ["-p"],
      "delivery": "arg",
      "timeoutMs": 120000
    }
  }
}
```

## Security Rules

- Provider command must come from known config/allowlist unless user explicitly adds custom provider.
- Never shell-concatenate untrusted prompt text.
- Use `Command::arg()` for arguments.
- Limit prompt size.
- Do not pass secrets from environment intentionally.
- Store debug logs with redaction.

## Acceptance Criteria

- Missing provider shows a useful error card.
- Provider timeout does not freeze UI.
- Output can stream into the frontend.
- Codex/opencode can be switched without UI rewrite.
- Region capture limitations are explicit.
- Provider process is killed on cancel/app shutdown.
