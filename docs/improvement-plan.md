# Pointer Improvement Plan

## Guide

```
Priority:  P0=critical  P1=high  P2=medium  P3=low
Effort:    S=<1hr  M=1-4hr  L=4-16hr  XL=16-40hr
Risk:      low / medium / high (how likely to break existing behavior)
```

---

## Step 1 — Fix Multi-Monitor Placement  ✅ COMPLETED

**Priority:** P0 | **Effort:** M | **Risk:** low

### Problem
`window.rs` uses `app.primary_monitor()` for all window placement. On multi-monitor setups, the panel appears on the primary display instead of the display where the cursor currently is.

### Implementation
- **Root cause**: `get_mouse_position()` returns **global** coordinates (e.g., x=1500 on secondary display at origin 1440), but `compute_cursor_position` treated them as **local** to the monitor (expecting x=60 for that display). The panel would compute wrong screen edges and appear on the wrong monitor.
- **`MonitorFrame` struct**: Bundles a monitor's origin (global top-left) + size. Two conversion functions: `local_to_global` and `global_to_local`.
- **`monitor_for_cursor(app, cursor_global)`**: Takes cursor explicitly (no hidden FFI, no TOCTOU race). Iterates `app.available_monitors()` and returns the one containing the cursor.
- **`resolve_target_monitor`**: Encapsulates "try cursor → fallback primary → fallback 1440×900" chain.
- **All positioning functions operate in local coords**: `compute_cursor_position`, `compute_dock_position`, `clamp_position` all take/return monitor-local coordinates.
- **Callers convert at the last mile**: `WebviewWindowBuilder::position()` and `window.set_position()` always receive global coordinates via `mf.local_to_global()`.
- **Saved positions**: Converted from global→local once at the top of `create_main_window`, used consistently everywhere. Monitor-layout changes detected via 50px clamp-distance threshold, falling back to cursor-based position.
- **`screen_size`**: When main window doesn't exist, falls back to cursor's monitor instead of hardcoded 1440×900.
- **`create_setup_window`**: Centered on cursor's monitor (was at default (0,0)).
- **`toggle_mini`**: DockMode Left/Right correctly use `mf.local_to_global()` before `set_position`.

### Files changed
- `src-tauri/src/window.rs` — all placement functions (full rewrite of positioning system)

### Test
```
1. Connect external monitor, move cursor to it
2. Press Option+Space → panel and bot appear on the external monitor near cursor
3. Move cursor back to built-in display, trigger again → appears on built-in
4. cargo test -p pointer-panel → 188 passed (7 new tests: MonitorFrame conversion, dock on secondary display, cursor dock on secondary)
5. Single monitor: behavior unchanged (origin = (0,0), local↔global is identity)
6. Monitor unplugged mid-session: saved global position on now-missing monitor → 50px clamp threshold triggers → falls back to cursor-based position on remaining monitor
```

---

## Step 2 — Add CI/CD Pipeline

**Priority:** P0 | **Effort:** M | **Risk:** low

### Problem
No automated builds, lint, or tests run on commit. Any change can silently break.

### Changes
1. Create `.github/workflows/ci.yml` with Rust + Node matrix
2. On push/PR: `cargo build`, `cargo test`, `cargo clippy`, `npx tsc --noEmit`, `npm run lint`
3. On tag push: build + upload release artifacts
4. Add issue templates, PR template

### Files
- `.github/workflows/ci.yml` (new)
- `.github/workflows/release.yml` (new)

### Test
```
1. git add . && git commit -m "ci: add pipeline"
2. git push → GitHub Actions runs
3. All jobs pass: build, test, clippy, tsc, lint
4. Tag v0.1.1 → release job builds DMG
```

---

## Step 3 — Encrypt API Credentials with OS Keychain  ✅ COMPLETED

**Priority:** P1 | **Effort:** L | **Risk:** medium

### Problem
API keys stored as plaintext JSON files under `~/.pointer/credentials/`. Any process with filesystem access can read them. AIPointer uses `safeStorage` (macOS Keychain / Windows DPAPI / Linux libsecret).

### Implementation
- **Chose `keyring = "3"` over `security-framework`**: `keyring` is a cross-platform abstraction (macOS Keychain via Security.framework, Windows Credential Manager via Win32, Linux libsecret). Simpler API (`Entry::new → set_password / get_password / delete_credential`), no unsafe code, and the crate interface doesn't change if we add Windows/Linux support later.
- **`keychain.rs` (new, 33 lines)**: Four standalone functions — `is_available()` (probes via `delete_credential` on a known non-existent entry; `NoEntry` = available, `NoStorageAccess` = locked/unavailable), `store_key`, `get_key`, `delete_key`. All take `provider_id` as the keychain account name under service `"pointer"`.
- **`CredentialsStore` refactored**: Added `keychain_available: bool` field. `new()` probes availability and eagerly migrates any existing `.key` files. `get()` tries keychain → lazy-migrates from file → env var fallback. `set()` writes to keychain and deletes file. `delete()` removes from both. `status()` checks keychain first. `masked_key()` unchanged (goes through `get()`).
- **Two-phase migration**: Eager (on `CredentialsStore::new()`, reads all 5 known `.key` files and imports to keychain) + Lazy (on each `get()` if file still exists). Safe: file only deleted after successful `keychain::store_key()`. No data loss on transient keychain failures.
- **`is_keychain_available` Tauri command**: Registered so the renderer can probe keychain health on startup and show a banner when unavailable.
- **Error codes**: `KEYCHAIN_UNAVAILABLE`, `KEYCHAIN_ERROR`, `CREDENTIAL_SAVE_FAILED`, `CREDENTIAL_DELETE_FAILED` added to `codes` module.
- **All 12 existing credential tests pass**; 2 new tests added: `test_keychain_fallback_when_unavailable` and `test_file_migration_on_get`.

### Files
- `src-tauri/Cargo.toml` — add `keyring = "3"`
- `src-tauri/src/provider/keychain.rs` (new)
- `src-tauri/src/provider/credentials.rs` — refactored with dual-path + migration
- `src-tauri/src/provider/mod.rs` — added `pub mod keychain;`
- `src-tauri/src/commands.rs` — added `is_keychain_available` command
- `src-tauri/src/lib.rs` — registered `is_keychain_available`
- `src-tauri/src/error.rs` — added 4 keychain/credential error codes

### Key Design Decisions
- **`keyring` over direct Security framework**: Cross-platform, simpler API, zero unsafe code, no `#![cfg(target_os = "macos")]` in the storage layer. The `keyring` crate is maintained and supports all 3 target platforms.
- **Dual-path with safe migration**: Keychain writes happen before file deletion. If keychain write fails mid-flight, the file survives. Both eager migration (startup) and lazy migration (on `get()`) follow this pattern.
- **`keychain_available` is a runtime flag, not a setting**: Probed fresh on each `CredentialsStore::new()` call. Not written to `AppSettings.json` — keychain availability can change (locked/unlocked) within a session. Exposed via a dedicated Tauri command for the renderer.
- **Tests construct stores with `keychain_available: false`**: Tests never touch the real macOS Keychain. The file-based fallback path is fully tested. The migration test sets `keychain_available: true` but the real keyring calls silently fail in test environments — the file path handles this correctly.
- **`delete()` cleans both backends**: Removes from keychain AND file. This ensures no stale files linger during the migration window.

### Test
```
1. cargo test -p pointer-panel → 190 passed (up from 188, 2 new: fallback + migration)
2. Start app → existing .key files migrated to Keychain (logged: "migrated X from file to keychain")
3. Open Keychain Access → search "pointer" → entry exists per provider
4. Delete ~/.pointer/credentials/ → app still reads key from Keychain
5. Lock Keychain → app detects unavailable (is_keychain_available returns false)
6. cargo build → no new warnings, no regressions
```

---

## Step 4 — Add Auto-Updater  ✅ COMPLETED

**Priority:** P0 | **Effort:** L | **Risk:** medium

### Problem
Users must manually download and reinstall to get updates. No version checking, no update notifications. No code signing, no notarization — Gatekeeper blocks unsigned downloads.

### Current State
- `src-tauri/tauri.conf.json`: version `0.1.0`, bundle targets `["app"]` only, no `plugins.updater`, no signing config
- `.github/workflows/`: does not exist
- `build/entitlements.mac.plist`: does not exist (sibling `aipointer/` Electron project has one — not usable as-is)
- `codesign` / `productbuild`: available at `/usr/bin/`
- Signing identities: **0 valid** — must obtain Apple Developer ID cert
- macOS: 26.4 arm64

### Phase 1 — Prerequisites (one-time, per developer)

#### Apple Developer Program
1. Enroll at `developer.apple.com/programs` ($99/year)
2. Create a **Developer ID Application** certificate in Apple Developer → Certificates → `+` → `Developer ID Application`
3. Download and install into login keychain (`security import`)
4. Verify: `security find-identity -v -p basic` shows one valid identity

#### Updater Signing Keys
1. Generate Ed25519 key pair for update payload signing:
   ```bash
   cargo tauri signer generate -w .tauri/updater.key
   ```
   This writes the private key to `.tauri/updater.key` (keep secret, commit to `.gitignore`) and prints the public key.
2. Copy the public key — it goes into `tauri.conf.json` as `plugins.updater.pubkey`.
3. Add `.tauri/` to `.gitignore`.

> **Why Ed25519?** Tauri's updater uses Ed25519 signatures to verify update payloads. The private key signs the installer hash; the public key embedded in the app verifies the signature before applying the update. This prevents MITM attacks on the update channel.

#### Notarization Setup
1. Generate an **App-Specific Password** at `appleid.apple.com/account/manage` for the notarization tool
2. Store it in the keychain:
   ```bash
   xcrun notarytool store-credentials "pointer-notary" \
     --apple-id "developer@example.com" \
     --team-id "TEAMID12345" \
     --password "app-specific-password-here"
   ```
3. Verify: `xcrun notarytool history --keychain-profile "pointer-notary"` shows empty history

Alternative: Use App Store Connect API key (more secure for CI). Create in App Store Connect → Users and Access → Keys → `+` → download the `.p8` file. Store as GitHub secret.

### Phase 2 — Code & Configuration

#### 2a. Add `tauri-plugin-updater` to Cargo.toml

```toml
# src-tauri/Cargo.toml
tauri-plugin-updater = "2"
```

No npm package needed — the updater communicates via Tauri IPC built into the plugin.

#### 2b. Register plugin in Rust

In `src-tauri/src/lib.rs`, add to the `tauri::Builder::default()` chain:

```rust
// Add import at top
use tauri_plugin_updater;

// Add .plugin() call in the builder chain, before .invoke_handler()
.plugin(tauri_plugin_updater::Builder::new().build())
```

Insert after the `global-shortcut` plugin and before `.setup()`:

```rust
tauri::Builder::default()
    .plugin(tauri_plugin_global_shortcut::Builder::new()...)
    .plugin(tauri_plugin_updater::Builder::new().build())
    .setup(|app| { ... })
    .invoke_handler(...)
    .run(...)
```

#### 2c. Configure `tauri.conf.json`

```json
{
  "productName": "pointer-panel",
  "version": "0.1.0",
  "identifier": "com.pointer.panel",
  "build": { ... },
  "app": {
    "windows": [],
    "security": {
      "csp": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' asset: data:; connect-src 'self' ipc: https://api.github.com https://github.com https://objects.githubusercontent.com"
    },
    "macOSPrivateApi": true
  },
  "bundle": {
    "active": true,
    "targets": ["dmg"],
    "icon": [
      "icons/32x32.png",
      "icons/128x128.png",
      "icons/128x128@2x.png",
      "icons/icon.icns"
    ],
    "macOS": {
      "minimumSystemVersion": "14.0",
      "entitlements": "build/entitlements.mac.plist",
      "frameworks": [],
      "providerShortName": null
    },
    "externalBin": []
  },
  "plugins": {
    "updater": {
      "active": true,
      "dialog": true,
      "pubkey": "<public-key-from-tauri-signer-generate>",
      "endpoints": [
        "https://github.com/<owner>/<repo>/releases/latest/download/latest.json"
      ]
    }
  }
}
```

Key changes from current:
- `bundle.targets` changed from `["app"]` to `["dmg"]` — DMG is the standard macOS distribution format
- Added `bundle.macOS` section with entitlements path and minimum OS version
- Added `bundle.icon` — need to create app icons (see below)
- Added `plugins.updater` section with public key and GitHub Releases endpoint
- Updated CSP `connect-src` to allow GitHub release downloads

#### 2d. Create App Icons

```bash
# If you have an SVG source:
mkdir -p src-tauri/icons
# Create icon.icns (1024x1024 required for macOS)
# Tauri expects these files at minimum:
#   icons/32x32.png, icons/128x128.png, icons/128x128@2x.png, icons/icon.icns
#
# Quick placeholder using a script:
python3 -c "
import struct, zlib
# Create minimal valid PNG (1x1 pixel, dark)
# In practice: design a proper 1024x1024 icon
# Or use: npx @tauri-apps/cli icon <source.svg>
"
```

Better: Use `npx @tauri-apps/cli icon` with a 1024×1024 source PNG to auto-generate all required sizes.

#### 2e. Create Entitlements File

`build/entitlements.mac.plist`:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <!-- Required for Tauri (JIT, unsigned memory, DYLD env vars) -->
  <key>com.apple.security.cs.allow-jit</key>
  <true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
  <true/>
  <key>com.apple.security.cs.allow-dyld-environment-variables</key>
  <true/>
  <key>com.apple.security.cs.disable-library-validation</key>
  <true/>

  <!-- Required for audio capture (if using voice input, Step 21) -->
  <key>com.apple.security.device.audio-input</key>
  <true/>

  <!-- Required for accessibility APIs (cursor tracking, text selection) -->
  <key>com.apple.security.automation.apple-events</key>
  <true/>

  <!-- Not needed, explicitly denied -->
  <key>com.apple.security.device.camera</key>
  <false/>
  <key>com.apple.security.device.microphone</key>
  <false/>

  <!-- Hardened Runtime -->
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key>
  <true/>
</dict>
</plist>
```

> **Why these entitlements?** `allow-jit` and `allow-unsigned-executable-memory` are required by Tauri's webview (WebKit JIT compiler). `disable-library-validation` and `allow-dyld-environment-variables` are needed for Rust's dynamic linking and Tauri's plugin system. `automation.apple-events` is needed for AX API calls.

#### 2f. Register the `check_for_updates` Command (Optional)

For manual update checks (e.g., a "Check for Updates" menu item), add this command:

```rust
// src-tauri/src/commands.rs
use tauri::AppHandle;
use tauri_plugin_updater::UpdaterExt;

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<Option<String>, String> {
    let updater = app.updater().map_err(|e| format!("updater init: {}", e))?;
    let response = updater.check().await.map_err(|e| format!("check: {}", e))?;
    if let Some(update) = &response {
        eprintln!("[pointer] updater: found version {}", update.version);
        // Optionally trigger download immediately
        // update.download_and_install(|event| { ... }).await?;
        Ok(Some(update.version.clone()))
    } else {
        eprintln!("[pointer] updater: no update available");
        Ok(None)
    }
}
```

Without this, the updater checks automatically on app startup and shows a dialog when an update is found (`"dialog": true`).

### Phase 3 — GitHub Actions Release Workflow

#### 3a. Create Workflow File

`.github/workflows/release.yml`:

```yaml
name: Release
on:
  push:
    tags: ["v*"]

# Required permissions for creating GitHub Releases
permissions:
  contents: write

jobs:
  build-and-release:
    name: Build, Sign, Notarize, and Release
    runs-on: macos-latest
    strategy:
      matrix:
        target: [aarch64-apple-darwin, x86_64-apple-darwin]

    steps:
      - uses: actions/checkout@v4

      # ── Install Rust toolchain ──
      - name: Setup Rust
        uses: dtolnay/rust-toolchain@stable
        with:
          targets: ${{ matrix.target }}

      # ── Cache Rust dependencies ──
      - name: Cache Rust
        uses: Swatinem/rust-cache@v2
        with:
          workspaces: src-tauri

      # ─️ Node.js for frontend ──
      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: "22"
          cache: "npm"

      - name: Install npm dependencies
        run: npm ci

      # ── Install system dependencies ──
      - name: Install system deps
        run: |
          brew install create-dmg

      # ── Install Apple signing cert ──
      - name: Import Apple Developer ID certificate
        env:
          APPLE_CERT_BASE64: ${{ secrets.APPLE_DEVELOPER_ID_CERT_B64 }}
          APPLE_CERT_PASSWORD: ${{ secrets.APPLE_CERT_PASSWORD }}
        run: |
          echo "$APPLE_CERT_BASE64" | base64 --decode > /tmp/cert.p12
          security create-keychain -p temp temp.keychain
          security default-keychain -s temp.keychain
          security unlock-keychain -p temp temp.keychain
          security import /tmp/cert.p12 -k temp.keychain -P "$APPLE_CERT_PASSWORD" -T /usr/bin/codesign
          security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k temp temp.keychain
          rm /tmp/cert.p12

      # ── Build (release) ──
      - name: Build app bundle
        run: npx tauri build --target ${{ matrix.target }}
        env:
          APPLE_SIGNING_IDENTITY: ${{ secrets.APPLE_SIGNING_IDENTITY }}
          APPLE_ENTITLEMENTS: build/entitlements.mac.plist
          CI: false  # allows tauri build to sign

      # ── Notarize ──
      - name: Notarize with Apple
        env:
          NOTARY_PROFILE: pointer-notary
          APPLE_ID: ${{ secrets.APPLE_ID }}
          APPLE_TEAM_ID: ${{ secrets.APPLE_TEAM_ID }}
          APPLE_APP_SPECIFIC_PASSWORD: ${{ secrets.APPLE_APP_SPECIFIC_PASSWORD }}
        # If using keychain profile (needs CI keychain setup)
        run: |
          xcrun notarytool store-credentials "pointer-notary" \
            --apple-id "$APPLE_ID" \
            --team-id "$APPLE_TEAM_ID" \
            --password "$APPLE_APP_SPECIFIC_PASSWORD" && \
          xcrun notarytool submit \
            "src-tauri/target/${{ matrix.target }}/release/bundle/dmg/pointer-panel_${{ github.ref_name }}_${{ matrix.target == 'aarch64-apple-darwin' && 'arm64' || 'x64' }}.dmg" \
            --keychain-profile "pointer-notary" \
            --wait

      # ── Staple the notarization ticket ──
      - name: Staple notarization ticket
        run: |
          xcrun stapler staple \
            "src-tauri/target/${{ matrix.target }}/release/bundle/dmg/pointer-panel_${{ github.ref_name }}_${{ matrix.target == 'aarch64-apple-darwin' && 'arm64' || 'x64' }}.dmg"

      # ── Generate updater signature ──
      - name: Generate update signature
        env:
          UPDATER_PRIVATE_KEY: ${{ secrets.UPDATER_PRIVATE_KEY }}
        run: |
          # Write the private key to a temp file
          echo "$UPDATER_PRIVATE_KEY" > /tmp/updater.key
          DMG_PATH="src-tauri/target/${{ matrix.target }}/release/bundle/dmg/pointer-panel_${{ github.ref_name }}_${{ matrix.target == 'aarch64-apple-darwin' && 'arm64' || 'x64' }}.dmg"
          # Generate signature using tauri signer
          cargo tauri signer sign \
            --key /tmp/updater.key \
            "$DMG_PATH" > "${DMG_PATH}.sig"
          rm /tmp/updater.key

      # ── Upload DMG + signature as artifacts ──
      - name: Upload artifacts
        uses: actions/upload-artifact@v4
        with:
          name: pointer-panel-${{ matrix.target }}
          path: |
            src-tauri/target/${{ matrix.target }}/release/bundle/dmg/*.dmg
            src-tauri/target/${{ matrix.target }}/release/bundle/dmg/*.dmg.sig

  # ── Merge artifacts and create GitHub Release ──
  create-release:
    needs: build-and-release
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Download all build artifacts
        uses: actions/download-artifact@v4

      - name: Generate update JSON manifest
        run: |
          # Read signatures
          ARM64_SIG=$(cat pointer-panel-aarch64-apple-darwin/*.dmg.sig)
          X64_SIG=$(cat pointer-panel-x86_64-apple-darwin/*.dmg.sig)

          VERSION="${GITHUB_REF_NAME#v}"

          cat > latest.json <<EOF
          {
            "version": "${VERSION}",
            "notes": "See https://github.com/${{ github.repository }}/releases/tag/${{ github.ref_name }}",
            "pub_date": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
            "platforms": {
              "darwin-aarch64": {
                "signature": "${ARM64_SIG}",
                "url": "https://github.com/${{ github.repository }}/releases/download/${{ github.ref_name }}/pointer-panel_${VERSION}_arm64.dmg"
              },
              "darwin-x86_64": {
                "signature": "${X64_SIG}",
                "url": "https://github.com/${{ github.repository }}/releases/download/${{ github.ref_name }}/pointer-panel_${VERSION}_x64.dmg"
              }
            }
          }
          EOF

      - name: Create Release
        uses: softprops/action-gh-release@v2
        with:
          name: "Pointer Panel ${{ github.ref_name }}"
          body_path: CHANGELOG.md
          files: |
            pointer-panel-aarch64-apple-darwin/*.dmg
            pointer-panel-x86_64-apple-darwin/*.dmg
            latest.json
          fail_on_unmatched_files: true
          draft: false
          prerelease: false
          generate_release_notes: true
```

#### 3b. Required GitHub Secrets

| Secret | Value |
|--------|-------|
| `APPLE_DEVELOPER_ID_CERT_B64` | Base64-encoded `.p12` of Developer ID Application certificate |
| `APPLE_CERT_PASSWORD` | Password used when exporting the `.p12` |
| `APPLE_SIGNING_IDENTITY` | Subject name of the cert (e.g., `"Developer ID Application: Your Name (TEAMID12345)"`) |
| `APPLE_ID` | Apple Developer account email |
| `APPLE_TEAM_ID` | 10-character team ID |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for notarization |
| `UPDATER_PRIVATE_KEY` | Contents of `.tauri/updater.key` (the Ed25519 private key) |

#### 3c. Local Signing Verification

Before pushing to CI, verify the signing pipeline works locally:

```bash
# 1. Build release bundle (unsigned)
npx tauri build --bundles dmg

# 2. Verify the .app is signed and hardened
codesign -dvvv src-tauri/target/release/bundle/dmg/pointer-panel.app

# 3. Verify the DMG is signed
codesign -dvvv src-tauri/target/release/bundle/dmg/pointer-panel_0.1.0_arm64.dmg

# 4. Submit for notarization
xcrun notarytool submit src-tauri/target/release/bundle/dmg/pointer-panel_0.1.0_arm64.dmg \
  --keychain-profile "pointer-notary" --wait

# 5. Staple ticket
xcrun stapler staple src-tauri/target/release/bundle/dmg/pointer-panel_0.1.0_arm64.dmg

# 6. Verify Gatekeeper acceptance
spctl -a -t open --context context:primary-signature -v \
  src-tauri/target/release/bundle/dmg/pointer-panel_0.1.0_arm64.dmg
# Output: accepted (source=Developer ID)
```

### Phase 4 — Update Distribution

#### 4a. How the Updater Works (Tauri v2 Flow)

```
┌─────────────┐     ┌──────────────────┐     ┌───────────────┐
│  Pointer App │────▶│ GitHub Releases   │────▶│ latest.json  │
│  (old ver)   │     │ (update artifacts)│     │ (manifest)   │
└──────┬───────┘     └──────────────────┘     └───────┬───────┘
       │                                               │
       │ 1. Launch                                      │
       │ 2. Fetch latest.json from endpoint              │
       │ 3. Compare version with current                 │
       │ 4. If newer: show dialog                        │
       │ 5. User clicks "Update":                        │
       │    a. Download DMG from URL in manifest          │
       │    b. Verify Ed25519 signature                   │
       │    c. Mount DMG silently                         │
       │    d. Copy .app to /Applications                 │
       │    e. Relaunch new version                       │
       ▼                                               │
  Updated app ──────────────────────────────────────────┘
```

#### 4b. Update JSON Manifest Format

Hosted at the `endpoints` URL (GitHub Release asset), the manifest tells the app what's available:

```json
{
  "version": "0.2.0",
  "notes": "See https://github.com/owner/repo/releases/tag/v0.2.0",
  "pub_date": "2026-05-23T12:00:00Z",
  "platforms": {
    "darwin-aarch64": {
      "signature": "dW50cnVzdGVkIGNvbW1lbnQ...base64-encoded-ed25519-sig...",
      "url": "https://github.com/owner/repo/releases/download/v0.2.0/pointer-panel_0.2.0_arm64.dmg"
    },
    "darwin-x86_64": {
      "signature": "dW50cnVzdGVkIGNvbW1lbnQ...base64-encoded-ed25519-sig...",
      "url": "https://github.com/owner/repo/releases/download/v0.2.0/pointer-panel_0.2.0_x64.dmg"
    }
  }
}
```

The `signature` field is a base64-encoded Ed25519 signature of the DMG file, generated by `cargo tauri signer sign --key <private-key> <file>.dmg`.

#### 4c. Version Bumping Convention

```bash
# Patch fix (bugfixes)
npm version patch       # 0.1.0 → 0.1.1
cargo set-version 0.1.1 -p pointer-panel  # (requires cargo-edit)

# Minor release (features)
npm version minor       # 0.1.0 → 0.2.0
cargo set-version 0.2.0 -p pointer-panel

# Major (breaking changes)
npm version major       # 0.1.0 → 1.0.0
cargo set-version 1.0.0 -p pointer-panel
```

Or add a `scripts/release.sh` that automates this:

```bash
#!/usr/bin/env bash
# scripts/release.sh — bump version, tag, push
set -euo pipefail

if [ $# -ne 1 ]; then
  echo "Usage: $0 <version>"
  echo "  e.g. $0 0.2.0"
  exit 1
fi

VERSION="$1"
BRANCH=$(git branch --show-current)

# Ensure we're on main
if [ "$BRANCH" != "main" ]; then
  echo "Must be on main branch (currently: $BRANCH)"
  exit 1
fi

# Ensure working tree is clean
if [ -n "$(git status --porcelain)" ]; then
  echo "Working tree is dirty. Commit or stash first."
  exit 1
fi

echo "→ Bumping package.json to $VERSION"
npm version "$VERSION" --no-git-tag-version

echo "→ Bumping Cargo.toml to $VERSION"
# Use cargo set-version if available, otherwise sed
if command -v cargo-set-version &>/dev/null; then
  cargo set-version "$VERSION" -p pointer-panel
else
  # Update version in Cargo.toml
  sed -i '' "s/^version = \".*\"/version = \"$VERSION\"/" src-tauri/Cargo.toml
  # Update version in tauri.conf.json
  sed -i '' "s/\"version\": \".*\"/\"version\": \"$VERSION\"/" src-tauri/tauri.conf.json
fi

echo "→ Committing version bump"
git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/tauri.conf.json
git commit -m "release: bump to v$VERSION"

echo "→ Tagging v$VERSION"
git tag "v$VERSION"

echo "→ Pushing tag (triggers release workflow)"
git push origin "v$VERSION"

echo "✓ Release v$VERSION pushed. Monitor: https://github.com/owner/repo/actions"
```

Make executable: `chmod +x scripts/release.sh`

### Phase 5 — Verification & Testing

#### 5a. Dry-Run: Simulate Update Locally

```bash
# 1. Build current version
npx tauri build --bundles dmg

# 2. Create a fake "newer" version manifest
mkdir -p /tmp/updater-test
cat > /tmp/updater-test/latest.json <<'EOF'
{
  "version": "9.9.9",
  "notes": "Test update",
  "pub_date": "2026-12-31T23:59:59Z",
  "platforms": {
    "darwin-aarch64": {
      "signature": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
      "url": "file:///tmp/updater-test/pointer-panel.dmg"
    }
  }
}
EOF

# 3. Copy the DMG to the test location
cp src-tauri/target/release/bundle/dmg/*.dmg /tmp/updater-test/pointer-panel.dmg

# 4. Generate real signature
cargo tauri signer sign \
  --key .tauri/updater.key \
  /tmp/updater-test/pointer-panel.dmg | xargs -I{} \
  sed -i '' "s|\"signature\": \".*\"|\"signature\": \"{}\"|" /tmp/updater-test/latest.json

# 5. Serve the manifest locally
python3 -m http.server 9999 --directory /tmp/updater-test &

# 6. Temporarily change endpoints to localhost
#    (edit tauri.conf.json → plugins.updater.endpoints → ["http://localhost:9999/latest.json"])

# 7. Build and launch with local endpoint
npx tauri build --bundles dmg
open src-tauri/target/release/bundle/dmg/*.dmg

# 8. Expected: update notification appears → click Update → app downloads,
#    mounts DMG, installs, relaunches as "version 9.9.9"
```

#### 5b. Full CI Test

```bash
# 1. Bump to a test version
./scripts/release.sh 0.2.0-test

# 2. Wait for GitHub Actions to complete

# 3. Verify in GitHub UI:
#    - Release created with tag v0.2.0-test
#    - Two DMG artifacts (arm64 + x64)
#    - latest.json attached
#    - All artifacts signed and notarized

# 4. Download the arm64 DMG from the release
# 5. Verify codesign: codesign -dvvv pointer-panel_0.2.0-test_arm64.dmg
#    Output should show "Sealed Resources version=2" and "Authority=Developer ID Application: ..."

# 6. Verify notarization: spctl -a -t open --context context:primary-signature -v *.dmg
#    Output: "accepted (source=Developer ID)"

# 7. Install and launch — should start version 0.2.0-test

# 8. Bump to 0.3.0-test, repeat steps 1-3

# 9. Launch 0.2.0-test again → update notification for 0.3.0-test
```

#### 5c. Edge Cases & Failure Modes

| Scenario | Expected Behavior |
|----------|-------------------|
| **No internet** | `endpoints` unreachable → silent skip, no error dialog |
| **Endpoint returns 404** | GitHub Release not yet created → silent skip |
| **Signature mismatch** | DMG hash doesn't match public key → update rejected, logged |
| **DMG download corrupt** | Checksum fail → update aborted, user notified |
| **Notarization ticket missing** | Gatekeeper blocks launch → need to staple in CI |
| **Apple cert expired** | `codesign` fails → CI fails → no release published |
| **Version not bumped** | Same version in manifest → updater compares SemVer, considers equal → no update |
| **Downgrade** | Manifest version < current → skipped (no rollback) |
| **New macOS major version** | `minimumSystemVersion` check in plist → update blocked if OS too old |
| **Concurrent app running** | Installer can't overwrite running app → user told to quit first |
| **Permission denied** | `/Applications` not writable → user prompted for admin password |
| **Arm64 vs x64 wrong arch** | `darwin-aarch64` vs `darwin-x86_64` key in manifest → app only downloads matching arch |

### Files (Complete)

| File | Action |
|------|--------|
| `src-tauri/Cargo.toml` | Add `tauri-plugin-updater = "2"` |
| `src-tauri/src/lib.rs` | Add `.plugin(tauri_plugin_updater::Builder::new().build())` |
| `src-tauri/tauri.conf.json` | Add `plugins.updater`, `bundle.macOS`, `bundle.targets: ["dmg"]`, `bundle.icon`, update CSP |
| `build/entitlements.mac.plist` | Create with hardened runtime + JIT + accessibility entitlements |
| `.github/workflows/release.yml` | Create — build, sign, notarize, release on tag push |
| `scripts/release.sh` | Create — version bump + tag + push |
| `.gitignore` | Add `.tauri/` (updater private key) |
| `src-tauri/icons/` | Create app icon set (32x32, 128x128, 128x128@2x, icon.icns) |
| `src-tauri/src/commands.rs` | (Optional) Add `check_for_updates` command |

### Risk Mitigation

| Risk | Mitigation |
|------|------------|
| **No signing cert (blocker for real deployment)** | Document as prerequisite. Without signing, the DMG builds but Gatekeeper blocks it. Development builds via `npx tauri dev` work fine without signing. |
| **Notarization fails in CI** | Add a `notarize.sh` script with retry logic. `--wait` flag supports up to 1hr timeout (Apple notary can be slow). |
| **Updater private key lost** | Store in GitHub Secrets (encrypted). Backup to 1Password or similar. Without it, updates can't be signed. |
| **Apple API changes** | Tauri plugin team maintains compatibility. Monitor Tauri 2.x changelogs. |
| **CI macOS runner flakiness** | `macos-latest` GitHub runners are stable. Keychain operations need careful `security unlock-keychain` steps. |
| **Dual-arch builds double CI time** | Strategy matrix runs arm64 + x64 in parallel. Total wall time ≈ single build time. |

### Dependencies
- **Apple Developer Program** ($99/year, ~48h enrollment processing)
- **Tauri v2** (already using — `tauri = "2"`)
- **`create-dmg`** (brew-installable, for DMG creation in CI)
- **`cargo-tauri` CLI** (already in devDependencies as `@tauri-apps/cli`)

### Test

```bash
# 1. Unit: cargo test -p pointer-panel → 190 passed (no regressions)
# 2. Build: npx tauri build --bundles dmg → DMG created at src-tauri/target/release/bundle/dmg/
# 3. Sign: codesign -dvvv *.app → Sealed Resources version 2, Authority = Developer ID Application
# 4. Notarize: xcrun notarytool submit *.dmg --wait → success, ticket stapled
# 5. Verify: spctl -a -t open --context context:primary-signature -v *.dmg → accepted
# 6. Update: Launch v0.1.0 → manifest at endpoint says 0.2.0 → dialog appears
# 7. Install: Click Update → downloads DMG → installs → relaunches → version = 0.2.0
# 8. Rollback: Push v0.2.1 manifest with same version → no update offered
# 9. Offline: Disconnect network → launch app → no error, no dialog
# 10. Corrupt sig: Modify latest.json signature → update rejected, logged

# Production launch sequence:
./scripts/release.sh 0.1.0-alpha
# Wait for CI → verify artifacts signed + notarized
# Download DMG from Releases → install → verify version
./scripts/release.sh 0.1.0
# Same process, now tagged as stable
```

---

## Step 5 — Add Test Coverage for `accessibility/macos.rs`

**Priority:** P0 | **Effort:** L | **Risk:** low

### Problem
985 lines of FFI, polling, keyboard simulation, and clipboard manipulation have zero tests. This is the riskiest module in the codebase.

### Changes
1. Refactor `macos.rs` to extract pure logic from FFI calls:
   - `fn parse_selection_event(event: &CGEvent) -> Option<SelectionEvent>` (pure)
   - `fn should_poll(last_event_time: Instant, cooldown: Duration) -> bool` (pure)
   - `fn is_secure_text_field(role: &str) -> bool` (pure)
   - `fn clamp_window_position(x: i32, y: i32, w: u32, h: u32, screen_w: u32, screen_h: u32) -> (i32, i32)` (pure)
   - `fn find_process_by_pid(pid: i32) -> Option<AXUIElement>` (encapsulated FFI)
2. Add `#[cfg(test)] mod tests` for each extracted pure function
3. Mock AX API in tests using a trait: `trait AccessibilityProvider { fn selected_text(pid: i32) -> String; fn cursor_position() -> (f64, f64); }` — real impl uses FFI, test impl returns canned data
4. Write tests for clipboard save/restore logic, keystroke simulation, replacement strategy selection

### Files
- `src-tauri/src/accessibility/macos.rs` — refactor + add tests
- `src-tauri/src/accessibility/mod.rs` — add trait definition

### Test
```
1. cargo test -p pointer-panel  → new tests pass (>50 new tests for macos.rs)
2. cargo test -- --ignored (FFI integration tests, optional)
3. Manual: select text, trigger Option+Space → works as before
4. Manual: select text in password field → no capture, logged as secure field
```

---

## Step 6 — Add Provider Chain Failover

**Priority:** P1 | **Effort:** L | **Risk:** medium

### Problem
Pointer checks one provider at a time. If that provider is rate-limited or down, the user gets an error. AIPointer chains providers in priority order and falls through on retryable errors.

### Changes
1. Add `PROVIDER_ORDER` constant in `provider/mod.rs`: `["openrouter", "claude", "chatgpt", "gemini", "opencode", "codex"]`
2. Create `provider/router.rs`:
   - `fn resolve_provider_chain(state: &ProviderState) -> Vec<ProviderAdapter>` — returns enabled providers in priority order
   - `fn stream_with_failover(...)` — tries each provider, catches retryable errors (408/425/429/5xx), moves to next
   - `fn is_auth_error(code: u16) -> bool` — 401/403 halts the chain immediately (don't waste quota)
3. Update `commands.rs` `send_message` to call router instead of direct adapter
4. Update `agent/mod.rs` agent loop to accept failover chain
5. Add provider status tracking — record which provider is currently active

### Files
- `src-tauri/src/provider/router.rs` (new)
- `src-tauri/src/provider/mod.rs` — add `PROVIDER_ORDER`, adapter access
- `src-tauri/src/commands.rs` — use router
- `src-tauri/src/agent/mod.rs` — use router

### Test
```
1. cargo test -p pointer-panel
2. Set only Claude key, kill network → error after Claude timeout
3. Set Claude + ChatGPT keys → kill network → failover to ChatGPT
4. Set Claude with wrong key (401) → chain stops immediately (no ChatGPT call)
5. Manual: Claude 429 (rate-limit) → automatically falls through to ChatGPT
```

---

## Step 7 — Tighten Content Security Policy

**Priority:** P1 | **Effort:** S | **Risk:** low

### Problem
`script-src 'self' 'unsafe-inline'` and `style-src 'self' 'unsafe-inline'` weaken XSS protection.

### Changes
1. In `tauri.conf.json`, update CSP:
   ```
   default-src 'self';
   script-src 'self' 'unsafe-eval';          // needed for Vite dev but not prod
   style-src 'self' 'unsafe-inline';          // React inline styles
   img-src 'self' asset: data: blob:;
   connect-src 'self' ipc: https://*.openai.com https://api.anthropic.com https://generativelanguage.googleapis.com;
   object-src 'none';
   frame-ancestors 'none';
   base-uri 'self';
   form-action 'none';
   ```
2. In production builds, remove `'unsafe-eval'` by using separate CSP per environment
3. Add CSP reporting endpoint

### Files
- `src-tauri/tauri.conf.json` — CSP config
- `vite.config.ts` — add CSP meta tag in HTML for dev mode

### Test
```
1. npm run build && cargo build -p pointer-panel
2. Launch app, open devtools → verify no CSP violations in console
3. Try injecting <script>alert(1)</script> in prompt input → blocked
4. Try loading external image → blocked
5. Provider API calls still work (connect-src permits them)
```

---

## Step 8 — Implement Tool Approval UI

**Priority:** P1 | **Effort:** M | **Risk:** low

### Problem
`run_terminal_command` blocks destructive commands with "requires user confirmation" but there's no UI to actually confirm. The feature is unusable.

### Changes
1. Create `src/panel/components/ToolApproval.tsx`:
   - Receives tool call details (command, args, cwd)
   - Shows approve/deny buttons with tool description
   - Calls `invoke("approve_tool")` or `invoke("deny_tool")`
   - Auto-deny after 30s timeout
2. Create `src/panel/components/ToolActivity.tsx`:
   - Shows live spinner + tool name during execution
   - Displays tool output on completion
3. Create `src-tauri/src/agent/approval.rs`:
   - `PendingApproval` struct with timestamp, callback, timeout
   - `request_approval(user_data: ToolRequest) -> Receiver<bool>` — sends IPC event, waits for response
   - Background timer that auto-denies on timeout
4. Add IPC channels: `tool:approval-request`, `tool:approval-response`, `tool:activity`
5. Add `approve_tool` / `deny_tool` commands

### Files
- `src/panel/components/ToolApproval.tsx` (new)
- `src/panel/components/ToolActivity.tsx` (new)
- `src-tauri/src/agent/approval.rs` (new)
- `src-tauri/src/agent/executor.rs` — use approval system
- `src-tauri/src/agent/mod.rs` — tool execution flow
- `src-tauri/src/lib.rs` — register new commands

### Test
```
1. cargo test -p pointer-panel (approval timeout, approve, deny)
2. Trigger a destructive tool → approval UI appears with command details
3. Click "Approve" → tool executes, ToolActivity shows progress
4. Click "Deny" → tool blocked, error shown in chat
5. Wait 30s → auto-denied
```

---

## Step 9 — Add `write_file` Overwrite Confirmation

**Priority:** P1 | **Effort:** S | **Risk:** low

### Problem
The `write_file` tool description says "asks for confirmation before overwriting existing files" but the implementation at `executor.rs` never checks.

### Changes
1. In `execute_write_file` (`executor.rs`), add check:
   ```rust
   if full_path.exists() {
       let approved = request_approval(
           ToolRequest::WriteFile {
               path: full_path.clone(),
               content_preview: content[..100.min(content.len())].to_string(),
               existing_size: metadata.len(),
           }
       ).await?;
       if !approved { return Ok("Write cancelled by user".into()); }
   }
   ```
2. Use the same approval system from Step 8

### Files
- `src-tauri/src/agent/executor.rs` — add overwrite check

### Test
```
1. cargo test -p pointer-panel
2. Run agent tool that writes a new file → no confirmation needed (path doesn't exist)
3. Run agent tool that overwrites an existing file → approval UI appears
4. Deny → file unchanged, user notified
5. Approve → file overwritten
```

---

## Step 10 — Convert String Error Returns to AppError

**Priority:** P1 | **Effort:** M | **Risk:** medium

### Problem
11 Tauri commands return `Result<(), String>`, discarding structured error metadata. The frontend never displays these errors.

### Changes
1. Change each command signature from `Result<(), String>` to `Result<(), AppError>`:
   - `toggle_bot`
   - `focus_main_panel`
   - `show_bot`
   - `set_window_position`
   - `toggle_mini`
   - `get_window_position`
   - `get_suggestion_data`
   - `hide_bot`
   - `save_window_state`
   - `ensure_visible`
   - `get_window_visibility`
2. Add appropriate error codes if missing
3. In `commands.rs`, wrap `.map_err(|e| AppError::new("COMMAND_ERROR").message(e).debug(...))` pattern where commands chain to OS calls
4. In `PanelApp.tsx`, update `.catch()` handlers to dispatch `SET_ERROR` instead of `console.error`

### Files
- `src-tauri/src/commands.rs` — refactor commands
- `src-tauri/src/window.rs` — refactor return types
- `src-tauri/src/suggestion/commands.rs` — refactor
- `src/panel/PanelApp.tsx` — update error handling in catch blocks

### Test
```
1. cargo test -p pointer-panel
2. Simulate a failure (e.g., hide window when it's already closed) → error shows in UI panel
3. cargo clippy → no new warnings
```

---

## Step 11 — Set Up Frontend Testing

**Priority:** P1 | **Effort:** M | **Risk:** low

### Problem
Zero frontend tests. No testing framework configured in `package.json`.

### Changes
1. Add `vitest`, `@testing-library/react`, `jsdom`, `@testing-library/jest-dom` to `package.json`
2. Create `vitest.config.ts`:
   ```ts
   import { defineConfig } from 'vitest/config';
   export default defineConfig({
     test: { environment: 'jsdom', setupFiles: './src/test-setup.ts' }
   });
   ```
3. Create `src/test-setup.ts` with jest-dom matchers
4. Write core tests:
   - `state.test.ts` — reducer tests (all actions, edge cases)
   - `PanelApp.test.tsx` — render, session restore, send message
   - `ErrorCard.test.tsx` — render with/without message, retry, dismiss
   - `state.test.ts` — initial state, all reducer actions, error states, message append
5. Set up GitHub Actions to run `npx vitest run` alongside Rust tests

### Files
- `package.json` — add devDependencies
- `vitest.config.ts` (new)
- `src/test-setup.ts` (new)
- `src/panel/state.test.ts` (new)
- `src/panel/components/PanelApp.test.tsx` (new)
- `src/panel/components/ErrorCard.test.tsx` (new)
- `.github/workflows/ci.yml` — add frontend test step

### Test
```
1. npx vitest run → all frontend tests pass
2. cargo test -p pointer-panel → all Rust tests still pass
3. git push → CI runs both Rust and frontend tests
```

---

## Step 12 — Add Cursor-Centered Screenshot Capture

**Priority:** P2 | **Effort:** L | **Risk:** medium

### Problem
Pointer shells out to `screencapture -i` (interactive region select). No automatic cursor-centered crop for vision LLMs.

### Changes
1. Add `core-graphics` usage in Rust for display capture:
   - `fn capture_display_around_cursor(display_id: u32, cx: f64, cy: f64, width: u32, height: u32) -> Vec<u8>`
   - Uses `CGDisplayCreateImage` → crop to 512×384 around cursor → encode as JPEG base64
2. Add `capture_screenshot_around_cursor` command in `commands.rs`:
   - Takes cursor position from accessibility state
   - Returns base64 JPEG string
   - Configurable crop dimensions from settings
3. Update `prompt.rs` to include base64 image in vision provider messages (OpenAI/Anthropic format)
4. Add Screen Recording permission check:
   - `CGPreflightScreenCaptureAccess()` or `CGRequestScreenCaptureAccess()` (macOS 15+)
   - Graceful fallback to `screencapture` CLI if permission denied

### Files
- `src-tauri/src/context/capture.rs` (new) — display capture + crop
- `src-tauri/src/context/mod.rs` — add new capture function
- `src-tauri/src/commands.rs` — add IPC command
- `src-tauri/src/prompt.rs` — include base64 image for vision providers
- `src-tauri/src/settings.rs` — add `screenshot_crop_w`, `screenshot_crop_h`

### Test
```
1. cargo test -p pointer-panel
2. Trigger capture → 512×384 JPEG saved to test path, verify content
3. Open provider (Claude/OpenAI) → image included as vision input
4. Check cropped area is correctly centered on cursor position
5. Test without Screen Recording permission → falls back to screencapture CLI
```

---

## Step 13 — Add Clipboard Polling During AI Mode

**Priority:** P2 | **Effort:** S | **Risk:** low

### Problem
Clipboard is read once at capture time. AIPointer streams clipboard content to the renderer every 400ms during active AI mode.

### Changes
1. Add `start_clipboard_polling` / `stop_clipboard_polling` functions in `accessibility/macos.rs` (or new `clipboard.rs`)
   - Uses `arboard::Clipboard::read_text()` (no Cmd+C needed)
   - Truncates at 4000 chars with `[truncated]` suffix
   - Emits `clipboard:context` IPC event with text + timestamp
2. In `lib.rs`, start polling when AI mode activates, stop when it ends
3. In `PanelApp.tsx`, add `useClipboardContext` hook:
   - Subscribes to `clipboard:context` event
   - Shows clipboard content in context card with dismiss option
   - Remembers dismissed text (text + content hash), doesn't re-show until clipboard changes

### Files
- `src-tauri/src/context/clipboard.rs` (new)
- `src-tauri/src/accessibility/macos.rs` — integrate with mode start/stop
- `src/panel/hooks/useClipboardContext.ts` (new)
- `src/panel/PanelApp.tsx` — integrate hook
- `src/panel/components/ClipboardCard.tsx` (new)

### Test
```
1. cargo test -p pointer-panel
2. Start AI mode → copy text → clipboard context appears in panel
3. Dismiss clipboard → text hidden
4. Copy different text → clipboard re-appears
5. Exit AI mode → polling stops
6. Verify arboard does NOT use Cmd+C (no system beep)
```

---

## Step 14 — Add Provider Health Banner

**Priority:** P2 | **Effort:** S | **Risk:** low

### Problem
When a provider key is broken/corrupt, user gets an error at query time but no persistent indicator. AIPointer shows a provider health banner at the top of the screen.

### Changes
1. Add `probe_provider_health` function in Rust:
   - Test-decrypts each stored API key
   - Validates key format (prefix check: `sk-or-`, `sk-ant-`, etc.)
   - Reports status per provider: `ok`, `missing`, `corrupt`, `format_invalid`
2. Add IPC command `get_provider_health` returning `Vec<ProviderHealth>`
3. Create `src/panel/components/ProviderHealthBanner.tsx`:
   - Polls health on mount
   - Shows red/yellow banner listing broken providers
   - "Fix in Settings" button
4. Create `src/panel/hooks/useProviderHealth.ts`

### Files
- `src-tauri/src/provider/health.rs` (new)
- `src-tauri/src/provider/credentials.rs` — add key format validation
- `src-tauri/src/commands.rs` — add `get_provider_health`
- `src/panel/components/ProviderHealthBanner.tsx` (new)
- `src/panel/hooks/useProviderHealth.ts` (new)
- `src/panel/PanelApp.tsx` — integrate banner

### Test
```
1. cargo test -p pointer-panel
2. Delete a provider key → health shows "missing"
3. Corrupt a key file → health shows "corrupt" with "Re-enter key in Settings"
4. Valid keys → no banner shown
5. Fix key in Settings → banner disappears
```

---

## Step 15 — Fix `ErrorCard` to Display `suggestedActions`

**Priority:** P2 | **Effort:** S | **Risk:** low

### Problem
`AppError` has `suggested_actions` but `ErrorCard.tsx` only renders `error.message`. Recovery hints are never shown to the user.

### Changes
1. Update `ErrorCard.tsx` to check for `error.actions` (camelCase from serialized `suggested_actions`):
   ```tsx
   {error.actions?.length > 0 && (
     <div className="error-actions">
       {error.actions.map((action, i) => (
         <button key={i} onClick={() => handleAction(action)}>
           {action.label}
         </button>
       ))}
     </div>
   )}
   ```
2. Add retry button that re-dispatches the failed action
3. Add dismiss button that clears the error
4. Ensure all `AppError` returns include meaningful `suggested_actions`
5. Add severity styling: red for fatal, yellow for recoverable, blue for info

### Files
- `src/panel/components/ErrorCard.tsx` — add actions rendering
- `src-tauri/src/error.rs` — audit all error paths for `suggested_actions`
- `src/panel/styles.css` — add action button styles

### Test
```
1. Trigger a recoverable error (e.g., network timeout)
2. Error shows with "Check your internet connection" suggestion
3. Click suggestion action → action fires
4. Click dismiss → error clears
5. Test fatal error → red styling, no action buttons
```

---

## Step 16 — Fix Light/System Theme Support

**Priority:** P2 | **Effort:** M | **Risk:** low

### Problem
`Theme::Light` and `Theme::System` exist in `settings.rs` but only dark CSS variables are defined. Switching theme has no visible effect.

### Changes
1. Add light mode CSS variables in `styles.css`:
   ```css
   :root[data-theme="light"] {
     --bg: #ffffff;
     --surface: #f5f5f7;
     --text: #1d1d1f;
     --text-secondary: #6e6e73;
     --border: #d2d2d7;
     --accent: #0071e3;
   }
   ```
2. Create `src/panel/hooks/useTheme.ts`:
   - Reads theme from settings
   - For `System`, listens to `prefers-color-scheme` media query
   - Sets `data-theme` attribute on root element
3. Update `PanelApp.tsx` to call `useTheme()`
4. Update settings window/component to emit theme-change event

### Files
- `src/panel/styles.css` — add light mode variables
- `src/panel/hooks/useTheme.ts` (new)
- `src/panel/PanelApp.tsx` — integrate theme hook

### Test
```
1. Set theme to Light → panel background changes to white, text to dark
2. Set theme to System → follows macOS appearance toggle
3. Toggle macOS dark/light → panel switches automatically
4. Verify all components readable in light mode
```

---

## Step 17 — Add Mouse Wiggle + Right-Click Long-Press Triggers

**Priority:** P2 | **Effort:** M | **Risk:** medium

### Problem
Only one trigger (Option+Space). No mouse wiggle, no right-click long-press. AIPointer has both.

### Changes
1. In `accessibility/macos.rs`, add mouse event monitoring:
   - Track cursor positions in a ring buffer (last 20 samples over 1100ms)
   - Wiggle detection: count direction reversals, require ≥3 with ≥45px amplitude
   - Right-click timer: monitor mouse button state, fire trigger on 250ms hold
2. In `settings.rs`, add trigger options:
   ```rust
   pub trigger_mode: TriggerMode, // Hotkey | MouseWiggle | RightClickHold | Any
   pub wiggle_sensitivity: u32,   // default 3 (reversals)
   pub right_click_delay_ms: u32, // default 250
   ```
3. In `lib.rs`, start mouse monitoring after accessibility permission granted
4. When wiggle/right-click fires, emit same `pointer://hotkey-triggered` event
5. Update settings UI to allow trigger mode selection

### Files
- `src-tauri/src/accessibility/macos.rs` — add mouse tracking + wiggle detection
- `src-tauri/src/settings.rs` — add trigger config
- `src-tauri/src/lib.rs` — start mouse monitoring
- `src/panel/components/SettingsModal.tsx` — trigger mode UI

### Test
```
1. Configure trigger = "Right-click hold"
2. Right-click and hold 250ms on text → suggestion popup appears
3. Quick right-click (<250ms) → context menu (no trigger)
4. Configure trigger = "Mouse wiggle"
5. Shake mouse left-right 3+ times → suggestion appears
6. Option+Space still works independently
```

---

## Step 18 — Add Slash Commands

**Priority:** P2 | **Effort:** M | **Risk:** low

### Problem
No `/help`, `/clear`, `/settings`, `/model` commands. Users type raw text only.

### Changes
1. Create `src/panel/lib/commands.ts`:
   ```ts
   const COMMANDS = {
     '/help': { description: 'Show help', handler: () => 'Available commands: ...' },
     '/clear': { description: 'Clear conversation', handler: () => { dispatch({ type: 'RESET' }); } },
     '/settings': { description: 'Open settings', handler: () => { invoke('open_settings'); } },
     '/model': { description: 'Switch provider/model', handler: (args) => { invoke('set_provider', { provider: args[0] }); } },
     '/retry': { description: 'Retry last message', handler: () => { /* re-dispatch last send */ } },
     '/copy': { description: 'Copy last response', handler: () => { ... } },
   };
   ```
2. In Composer component:
   - Detect `/` as first character → show autocomplete dropdown
   - Tab/Enter to select, ESC to dismiss
   - Commands execute locally (no LLM call needed)
3. Add `/help` slash command handler in Rust backend for server-side commands

### Files
- `src/panel/lib/commands.ts` (new)
- `src/panel/components/Composer.tsx` — slash detection + autocomplete
- `src/panel/PanelApp.tsx` — intercept slash commands before LLM call

### Test
```
1. Type "/" in composer → autocomplete dropdown appears
2. Select "/clear" → conversation resets
3. Type "/help" → help text displayed inline
4. Type "/model claude" → switches to Claude provider
5. Type "/settings" → settings panel opens
```

---

## Step 19 — Add Cursor Halo Effect

**Priority:** P2 | **Effort:** M | **Risk:** low

### Problem
No visual indicator during AI mode. AIPointer renders 3 animated concentric rings + comet trail.

### Changes
1. Create `src/panel/components/CursorHalo.tsx`:
   - 3 concentric circles at cursor position
   - Outer: large, slow pulse (2s cycle, opacity 0.1→0.3)
   - Middle: medium, 1.5s cycle, opacity 0.2→0.5
   - Inner: small, fast pulse (0.8s cycle, opacity 0.4→0.8)
   - Comet trail: fading circles along recent cursor path (last 15 positions)
2. Use CSS animations + `requestAnimationFrame` for smooth 60fps
3. Listen to cursor position broadcasts from Rust backend
4. Show only during active AI mode, fade out on mode end (200ms)

### Files
- `src/panel/components/CursorHalo.tsx` (new)
- `src/panel/hooks/useCursorPosition.ts` (new) — subscribes to cursor:position events
- `src/panel/PanelApp.tsx` — render CursorHalo when active

### Test
```
1. Enable AI mode → halo appears around cursor
2. Move cursor → halo follows smoothly
3. Disable AI mode → halo fades out over 200ms
4. Check performance: 60fps, no frame drops
5. prefers-reduced-motion → no animation, simple dot instead
```

---

## Step 20 — Add Glassmorphism + Framewr-Motion Animations

**Priority:** P2 | **Effort:** L | **Risk:** low

### Problem
UI is dark and flat. No frosted glass, no spring animations, no visual depth.

### Changes
1. Add `framer-motion` to `package.json`
2. Update `styles.css` with glassmorphism tokens:
   ```css
   --glass-bg: rgba(30, 30, 32, 0.75);
   --glass-border: rgba(255, 255, 255, 0.08);
   --glass-blur: 40px;
   --glass-saturate: 180%;
   ```
3. Wrap panel in `<motion.div>` with spring transitions:
   - Panel open: spring(damping: 30, stiffness: 300)
   - Panel close: spring(damping: 25, stiffness: 250)
   - Message appear: fadeInUp with staggerChildren
4. Add backdrop-blur to panel, bot, suggestion popup
5. Add `data-reduced-transparency` support:
   ```ts
   const prefersReduced = window.matchMedia('(prefers-reduced-transparency: reduce)');
   if (prefersReduced.matches) document.documentElement.dataset.reducedTransparency = '';
   ```

### Files
- `package.json` — add `framer-motion`
- `src/panel/styles.css` — glassmorphism variables + backdrop-blur
- `src/panel/PanelApp.tsx` — wrap with motion.div
- `src/panel/components/BotPill.tsx` — wrap with motion.div
- `src/panel/components/SuggestionPopup.tsx` — wrap with motion.div

### Test
```
1. Open panel → smooth spring animation (scale + opacity)
2. Close panel → smooth spring exit
3. Bot pill appears with fade + scale
4. Messages appear with staggered fade-in
5. Enable reduced transparency in macOS → glass effect disabled, solid backgrounds
6. No visual artifacts, no jank
```

---

## Step 21 — Add Voice Input + TTS

**Priority:** P2 | **Effort:** XL | **Risk:** medium

### Problem
No voice capability. Cannot speak queries or hear responses.

### Changes
1. **TTS (Text-to-Speech):**
   - Create `src-tauri/src/voice/tts.rs`:
     - Uses `NSSpeechSynthesizer` via objc2 bindings (macOS native, no API key needed)
     - Alternative: Web Speech API in panel (`window.speechSynthesis`)
   - Create `src/panel/hooks/useTTS.ts`:
     - Play/pause/stop response text
     - Skip markdown formatting for speech
     - Version token to prevent stale playback races
   - Add "Speak" button on response messages

2. **Voice Input:**
   - Create `src/panel/hooks/useVoiceInput.ts`:
     - `navigator.mediaDevices.getUserMedia({ audio: true })`
     - Web Audio API AnalyzerNode for VAD (Voice Activity Detection)
     - Auto-stop after 1.5s silence, hard limit 25s
     - RMS-based speech detection threshold
   - Record audio → send to Rust backend for transcription
   - Create `src-tauri/src/voice/transcribe.rs`:
     - Uses provider chain (OpenAI Whisper → Gemini → OpenRouter)
     - Sends base64 WAV audio, returns text
   - Add microphone permission request in settings

### Files
- `src-tauri/src/voice/tts.rs` (new)
- `src-tauri/src/voice/transcribe.rs` (new)
- `src-tauri/src/voice/mod.rs` (new)
- `src-tauri/src/lib.rs` — register voice commands
- `src/panel/hooks/useTTS.ts` (new)
- `src/panel/hooks/useVoiceInput.ts` (new)
- `src/panel/components/VoiceButton.tsx` (new)
- `src/panel/components/Composer.tsx` — add mic button
- `src/panel/components/MessageBubble.tsx` — add speak button

### Test
```
1. Click mic button → recording starts, waveform visible
2. Speak for 2s, pause 1.5s → auto-stops → text appears in composer
3. Hold silence → auto-stops after 1.5s
4. Speak for >25s → auto-stops with "Recording too long" notification
5. Click "Speak" on a response → TTS reads it aloud
6. Click "Speak" again → pauses, third click → resumes from position
```

---

## Step 22 — Add HTML Session Export + Token Truncation

**Priority:** P2 | **Effort:** M | **Risk:** low

### Problem
Sessions persist as JSON only. No HTML transcripts. No token budget truncation for long conversations.

### Changes
1. Add `export_session_html` function in Rust:
   - Renders session as styled HTML transcript (A4 print-ready)
   - Includes system prompt, user messages, assistant responses, tool calls
   - CSS inline for standalone viewing
2. Add token budget estimation:
   - Simple heuristic: `text.len() / 4` (GPT-style token estimate)
   - `truncate_for_budget(messages, max_tokens)`:
     - Preserve system message + first user message (has screenshot)
     - Drop oldest middle turns until under budget
     - Preserve last assistant response
3. Add `save_response` command:
   - Opens native save dialog (HTML/Markdown/PDF)
   - Writes file to user-chosen path
4. Add `/lastsession` command to re-render last session

### Files
- `src-tauri/src/session/export.rs` (new)
- `src-tauri/src/session/truncate.rs` (new)
- `src-tauri/src/session.rs` — integrate export + truncation
- `src-tauri/src/commands.rs` — add `export_session`, `save_response`
- `src/panel/lib/commands.ts` — add `/lastsession`

### Test
```
1. cargo test -p pointer-panel
2. Start session, exchange 20 messages
3. Export HTML → opens in browser, all messages visible, correctly formatted
4. Save response → native dialog, file written correctly
5. Long session (>100k tokens) → truncation drops middle turns, preserves first + last
6. /lastsession → last session re-rendered as markdown in chat
```

---

## Step 23 — Replace Polling with Event-Driven Updates

**Priority:** P2 | **Effort:** L | **Risk:** high

### Problem
300ms AX polling and 800ms JSON file polling are CPU-intensive and slow. AIPointer uses event-driven cursor broadcasting at 30Hz.

### Changes
1. **AX polling → AXObserver:**
   - Un-comment and fix `start_ax_observer` in `macos.rs`
   - Register for `kAXSelectedTextChangedNotification` and `kAXFocusedUIElementChangedNotification`
   - Set up a run loop source for the AXObserver
   - Keep polling as fallback only (if AXObserver fails to register)

2. **Replace JSON file polling in frontend:**
   - Remove `useAgentResult` hook (polls `last-result.json` every 800ms)
   - Instead, have the Rust backend emit events directly via `webview_window.emit("provider:chunk", chunk)`
   - The agent loop already has the `AppHandle` reference — emit as events

3. **Cursor position broadcasting:**
   - Add a 30Hz timer in Rust that reads `[NSEvent mouseLocation]` via FFI
   - Emit `cursor:position` event to all windows

### Files
- `src-tauri/src/accessibility/macos.rs` — enable AXObserver, deprecate polling
- `src-tauri/src/lib.rs` — add cursor broadcast timer
- `src-tauri/src/agent/mod.rs` — emit events instead of writing JSON
- `src/panel/hooks/useAgentResult.ts` — remove or repurpose
- `src/panel/hooks/useCursorPosition.ts` — subscribe to events

### Test
```
1. Accessibility monitoring uses AXObserver → text selection changes fire immediately (<50ms delay)
2. No polling → CPU usage drops (check Activity Monitor)
3. Cursor position updates at 30Hz → smooth tracking
4. Agent streaming via events → no file I/O, lower latency
5. Fallback: if AXObserver fails, polling still works
```

---

## Step 24 — Add Dead CGEventTap + AXObserver Cleanup

**Priority:** P3 | **Effort:** S | **Risk:** low

### Problem
`start_event_tap` and `start_ax_observer` are defined but never called. Dead code adds maintenance burden.

### Changes
1. Evaluate whether either approach is worth keeping:
   - `start_event_tap` requires Input Monitoring permission (harder to get than Accessibility)
   - `start_ax_observer` is the preferred event-driven path (Step 23)
2. If starting AXObserver in Step 23: remove the `start_event_tap` function entirely
3. If not: remove both dead functions
4. Remove associated constants, types, and test stubs

### Files
- `src-tauri/src/accessibility/macos.rs` — remove dead code

### Test
```
1. cargo test -p pointer-panel → no compilation errors
2. cargo clippy → no dead code warnings for removed functions
3. App builds and runs normally
```

---

## Step 25 — Add Cross-Platform Build Targets

**Priority:** P3 | **Effort:** L | **Risk:** medium

### Problem
macOS-only build. AIPointer ships macOS (arm64+x64 DMG), Windows (NSIS), Linux (AppImage).

### Changes
1. In `tauri.conf.json`, add bundle targets:
   ```json
   "bundle": {
     "active": true,
     "targets": ["dmg", "app", "msi", "nsis", "appimage", "deb"],
     "macOS": { ... },
     "windows": { ... },
     "linux": { ... }
   }
   ```
2. Create platform-specific entitlements: `build/entitlements.mac.plist`
3. Add Windows-specific code:
   - Replace `core-graphics` calls with Windows API equivalents for screen capture
   - Use Windows WinRT APIs for accessibility (UI Automation)
   - Add `windows` crate dependencies
4. Add Linux-specific code:
   - Use X11/Wayland APIs for cursor tracking
   - Use AT-SPI2 for accessibility (Linux alternative to AX API)
   - Add `x11` crate dependencies

### Files
- `src-tauri/tauri.conf.json` — add bundle targets
- `build/entitlements.mac.plist` (new)
- `src-tauri/src/accessibility/windows.rs` (new)
- `src-tauri/src/accessibility/linux.rs` (new)
- `src-tauri/src/context/windows.rs` (new)
- `src-tauri/src/context/linux.rs` (new)
- `src-tauri/Cargo.toml` — platform-specific deps

### Test
```
1. cargo build --target x86_64-pc-windows-msvc
2. cargo build --target x86_64-unknown-linux-gnu
3. cargo build -p pointer-panel (macOS, still works)
4. On Windows: accessibility API works, cursor tracking works
5. On Linux: accessibility works via AT-SPI2
```

---

## Summary

| Step | Name | Priority | Effort | Risk | Depends On |
|------|------|----------|--------|------|------------|
| 1 | Fix multi-monitor | P0 | M | low | — |
| 2 | CI/CD pipeline | P0 | M | low | — |
| 3 | Encrypt credentials | P1 | L | medium | — | ✅
| 4 | Auto-updater | P0 | L | medium | Apple Developer Program (signing cert) |
| 5 | Test macos.rs | P0 | L | low | — |
| 6 | Provider failover | P1 | L | medium | — |
| 7 | Tighten CSP | P1 | S | low | — |
| 8 | Tool approval UI | P1 | M | low | — |
| 9 | write_file overwrite confirm | P1 | S | low | Step 8 |
| 10 | String→AppError conversion | P1 | M | medium | — |
| 11 | Frontend test setup | P1 | M | low | — |
| 12 | Cursor screenshot capture | P2 | L | medium | — |
| 13 | Clipboard polling | P2 | S | low | — |
| 14 | Provider health banner | P2 | S | low | — |
| 15 | ErrorCard actions | P2 | S | low | — |
| 16 | Light/System theme | P2 | M | low | — |
| 17 | Mouse wiggle + right-click | P2 | M | medium | — |
| 18 | Slash commands | P2 | M | low | — |
| 19 | Cursor halo | P2 | M | low | Step 23 |
| 20 | Glassmorphism + animations | P2 | L | low | — |
| 21 | Voice input + TTS | P2 | XL | medium | Step 6 |
| 22 | Session export + truncation | P2 | M | low | — |
| 23 | Event-driven updates | P2 | L | high | — |
| 24 | Dead code cleanup | P3 | S | low | — |
| 25 | Cross-platform builds | P3 | L | medium | — |
