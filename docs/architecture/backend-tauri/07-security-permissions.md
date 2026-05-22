# 07 — Security and Permissions

## Security Philosophy

Pointer is powerful because it can see desktop context. The backend must make that power visible, bounded, and recoverable.

Principles:

1. Capture only what the user invoked.
2. Store locally by default.
3. Send only to the selected provider.
4. Never execute untrusted shell text.
5. Prefer allowlists over broad capabilities.
6. Make sensitive operations obvious in UI.

## Tauri Capabilities

Current capability file:

```json
{
  "identifier": "default",
  "windows": ["main"],
  "permissions": ["core:default", "core:window:default"]
}
```

Target should remain minimal. Add permissions only when needed.

## Filesystem Access

Avoid broad frontend filesystem permissions. Prefer backend commands:

- `load_session`
- `save_session`
- `read_capture_thumbnail`
- `clear_history`

Allowed backend roots:

```txt
~/.pointer/
```

Temporary compatibility roots:

```txt
/tmp/pointer-*.png
```

Reject paths outside allowed roots unless explicitly user-selected.

## Command Execution Safety

Provider execution must not use shell interpolation.

Bad:

```rust
Command::new("sh").arg("-c").arg(format!("opencode run {}", prompt))
```

Good:

```rust
Command::new("opencode")
  .arg("run")
  .arg(prompt)
```

## Provider Allowlist

Built-in providers:

- `opencode`
- `codex`
- `claude`

Custom providers should require explicit settings and clear UI label:

```txt
Custom provider: /path/to/my-provider
```

## Prompt and Context Safety

- Limit prompt size.
- Escape/structure context in prompts.
- Do not treat selected text as commands.
- Redact obvious secrets in logs.
- Never log full selected text by default unless debug mode is enabled.

## Screenshot Privacy

Region capture is safer than full screen, but still sensitive.

Rules:

- Region capture must be user-initiated.
- Full screenshot requires explicit command.
- Show thumbnail before/while sending.
- Store screenshot only if `saveScreenshots` is enabled.
- Provide clear delete/clear history action.

## macOS Permissions

Pointer may require:

| Permission | Needed For | Failure UX |
|---|---|---|
| Accessibility | active app, UI automation, keyboard/mouse | `Open Privacy Settings` |
| Screen Recording | screenshot/region capture | `Enable Screen Recording` |
| Automation | System Events / app scripting | `Allow Pointer automation` |

Backend should normalize permission failures.

Example:

```json
{
  "code": "SCREEN_RECORDING_PERMISSION_REQUIRED",
  "message": "Pointer needs Screen Recording permission to capture a region.",
  "recoverable": true,
  "suggestedActions": ["Open System Settings"]
}
```

## Action Risk Levels

Reuse Pointer’s safety levels in backend code.

| Level | Meaning | Examples | Backend Policy |
|---|---|---|---|
| L0 | Read-only | active app, selected text | allowed after invocation |
| L1 | Local safe | screenshot, copy to clipboard | allowed with visible UI |
| L2 | Reversible mutation | type text, run safe command | confirm/explicit mode |
| L3 | External side effect | deploy, submit form | explicit approval |
| L4 | Dangerous | destructive shell/system ops | block |

## Logging Policy

Default logs should include:

- timestamps
- state transitions
- provider id
- error codes
- elapsed time

Default logs should not include:

- full selected text
- full provider prompts
- screenshots
- secrets/environment values

Debug mode can include more, but must be opt-in.

## Frontend Injection Risk

Current React UI renders `drawer.html` using `dangerouslySetInnerHTML` as a local compatibility bridge. This is acceptable only temporarily and should be phased out.

Target:

- render structured JSON
- sanitize markdown output
- disable remote script injection
- never inject provider output as raw HTML

## CSP

Current config uses:

```json
"csp": null
```

Target should restore a restrictive CSP once file-HTML injection is replaced.

Recommended future CSP:

```txt
default-src 'self';
img-src 'self' asset: file: data:;
style-src 'self' 'unsafe-inline';
script-src 'self';
connect-src 'none';
```

## Acceptance Criteria

- Frontend cannot read arbitrary files.
- Provider prompts are not shell-concatenated.
- Permission failures are structured and actionable.
- Logs do not leak selected text by default.
- User can clear local sessions/captures.
- Raw HTML injection is replaced before enabling stricter CSP.
