#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo ""
echo "  Pointer — Installer"
echo "  ──────────────────────────────────────────────────"
echo ""

# ─── 1. Build Tauri Panel ──────────────────────────────────
echo "  [1/5] Building frontend + Tauri panel..."
cd "$ROOT"
npx vite build --logLevel silent 2>/dev/null || echo "  ○ Vite build skipped"

cd "$ROOT/src-tauri"
if cargo build --release 2>&1; then
  echo "  ✓ Panel binary built"
else
  echo "  ⚠  Build failed — check errors above"
  exit 1
fi

# ─── 2. Copy panel binary ──────────────────────────────────
echo ""
echo "  [2/5] Copying panel to panel/..."
mkdir -p "$ROOT/panel"

APP_TARGET="$ROOT/panel/pointer-panel.app"
RELEASE_BIN="$ROOT/src-tauri/target/release/pointer-panel"

# Try full app bundle from tauri build first
BUNDLE_SRC="$ROOT/src-tauri/target/release/bundle/macos/pointer-panel.app"
if [[ -d "$BUNDLE_SRC" ]]; then
  rm -rf "$APP_TARGET"
  cp -r "$BUNDLE_SRC" "$APP_TARGET"
  echo "  ✓ pointer-panel.app copied from tauri bundle"
elif [[ -d "$APP_TARGET" ]]; then
  # Update binary in existing bundle
  BUNDLE_BIN="$APP_TARGET/Contents/MacOS/pointer-panel"
  cp "$RELEASE_BIN" "$BUNDLE_BIN"
  echo "  ✓ Binary updated in existing bundle"
else
  # Create minimal app bundle from scratch
  mkdir -p "$APP_TARGET/Contents/MacOS"
  mkdir -p "$APP_TARGET/Contents/Resources"
  cp "$RELEASE_BIN" "$APP_TARGET/Contents/MacOS/pointer-panel"

  cat > "$APP_TARGET/Contents/Info.plist" << 'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key>
  <string>pointer-panel</string>
  <key>CFBundleIdentifier</key>
  <string>com.pointer.panel</string>
  <key>CFBundleName</key>
  <string>Pointer Panel</string>
  <key>CFBundleVersion</key>
  <string>0.1.0</string>
  <key>CFBundleShortVersionString</key>
  <string>0.1.0</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>LSUIElement</key>
  <true/>
</dict>
</plist>
PLIST
  echo "  ✓ App bundle created from binary"
fi

chmod +x "$APP_TARGET/Contents/MacOS/pointer-panel" 2>/dev/null || true

# ─── 3. Install Automator Services (hotkeys) ───────────────
echo ""
echo "  [3/5] Installing hotkey services..."
bash "$ROOT/scripts/install-hotkeys.sh"
bash "$ROOT/scripts/install-rightclick-service.sh"
echo "  ✓ Hotkey services installed"

# ─── 4. Install skhd + configure hotkeys ─────────────────
echo ""
echo "  [4/5] Setting up global hotkeys..."

if command -v skhd &>/dev/null; then
  echo "  ✓ skhd already installed"
else
  echo "  Installing skhd via Homebrew..."
  if brew install koekeishiya/formulae/skhd 2>&1 | tail -1; then
    echo "  ✓ skhd installed"
  else
    echo "  ⚠  skhd install failed. Install manually:"
    echo "     brew install koekeishiya/formulae/skhd"
  fi
fi

if command -v skhd &>/dev/null; then
  mkdir -p "$HOME/.config/skhd"
  cat > "$HOME/.config/skhd/skhdrc" << SKHD
# Pointer hotkeys — installed by scripts/install.sh

# ⌥Space — Ask Pointer: selected text/clipboard → floating panel
alt - space : cd $ROOT && node src/agent/pointer-drawer.js --text

# ⌥R — Capture Region: drag screen region → floating panel
alt - r : cd $ROOT && node src/agent/pointer-drawer.js --region
SKHD
  echo "  ✓ skhd config written (~/.config/skhd/skhdrc)"

  if pgrep -x skhd &>/dev/null; then
    skhd --restart 2>/dev/null || true
    echo "  ✓ skhd restarted with new config"
  else
    skhd --start-service 2>/dev/null && echo "  ✓ skhd started (launch agent)" || echo "  Starting skhd manually..."
    nohup skhd > /dev/null 2>&1 &
    echo "  ✓ skhd running"
  fi
  echo ""
  echo "  ✅ Hotkeys active:"
  echo "     ⌥Space   Ask Pointer with selected text/clipboard"
  echo "     ⌥R       Capture screen region with Pointer"
fi

# ─── 5. Summary ────────────────────────────────────────────
echo ""
echo "  ──────────────────────────────────────────────────"
echo "  ✅ Installation complete!"
echo ""
echo "  Installed:"
echo "    panel/pointer-panel.app     — Tauri conversation panel"
echo "    ~/Library/Services/Pointer* — hotkey services"
echo ""
echo "  Usage:"
echo "    ⌥Space   Ask Pointer with selected text/clipboard"
echo "    ⌥R       Capture screen region with Pointer"
echo "    ⌘W       Close the panel"
echo ""

if [[ -d "$ROOT/panel/pointer-panel.app" ]]; then
  echo "  Panel: ✓ ready ($(du -sh "$ROOT/panel/pointer-panel.app" | cut -f1))"
else
  echo "  Panel: ⚠  not found — run install again"
fi
echo ""
