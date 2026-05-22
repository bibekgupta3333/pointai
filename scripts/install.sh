#!/bin/bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo ""
echo "  Pointer — Installer"
echo "  ──────────────────────────────────────────────────"
echo ""

# ─── 1. Build Tauri Panel ──────────────────────────────────
echo "  [1/5] Building Tauri panel..."
cd "$ROOT"
npx vite build --logLevel silent 2>/dev/null || echo "  ○ Vite build skipped (already built or not needed)"
cd "$ROOT/src-tauri"
if cargo build --release 2>&1; then
  echo "  ✓ Panel binary built"
else
  echo "  ⚠  Build failed — check cargo errors above"
fi

# ─── 2. Copy panel binary ──────────────────────────────────
echo ""
echo "  [2/5] Copying panel to panel/..."
mkdir -p "$ROOT/panel"

APP_TARGET="$ROOT/panel/pointer-panel.app"
if [[ -d "$APP_TARGET" ]]; then
  echo "  ✓ pointer-panel.app already exists at panel/"
else
  # Try to find the app bundle from a previous tauri build
  APP_BUNDLE=$(find "$ROOT/src-tauri/target/release/bundle" -name "*.app" -type d 2>/dev/null | head -1)
  if [[ -n "$APP_BUNDLE" ]]; then
    cp -r "$APP_BUNDLE" "$APP_TARGET"
    echo "  ✓ pointer-panel.app copied from ${APP_BUNDLE}"
  else
    # Build the app bundle (creates DMG, cleans up .app)
    cd "$ROOT/src-tauri"
    npx tauri build 2>&1 | tail -1
    # Extract .app from the DMG
    DMG=$(ls -t "$ROOT/src-tauri/target/release/bundle/dmg/"*.dmg 2>/dev/null | head -1)
    if [[ -n "$DMG" ]]; then
      MNT=$(mktemp -d)
      hdiutil attach "$DMG" -mountroot "$MNT" -quiet 2>/dev/null
      APP_IN_DMG=$(find "$MNT" -name "*.app" -type d 2>/dev/null | head -1)
      if [[ -n "$APP_IN_DMG" ]]; then
        cp -r "$APP_IN_DMG" "$APP_TARGET"
        echo "  ✓ pointer-panel.app extracted from DMG"
      fi
      hdiutil detach "$MNT"/* -quiet 2>/dev/null || true
      rm -rf "$MNT"
    else
      echo "  ⚠  App bundle not found. Build manually:"
      echo "     cd src-tauri && npx tauri build"
      echo "     Then copy from the DMG or build output"
    fi
  fi
fi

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
# Keep the global surface intentionally small: two commands only.

# ⌥Space — Ask Pointer: selected text/clipboard → floating panel
alt - space : cd $ROOT && node src/agent/pointer-drawer.js --text

# ⌥R — Capture Region: drag screen region → floating panel
alt - r : cd $ROOT && node src/agent/pointer-drawer.js --region
SKHD
  echo "  ✓ skhd config written (~/.config/skhd/skhdrc)"

  # Restart or start skhd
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
echo "    ~/Library/Services/Pointer* — two hotkey services"
echo "    ~/Library/Services/AskPointer.workflow — right-click"
echo ""
echo "  Usage:"
echo "    ⌥Space   Ask Pointer with selected text/clipboard"
echo "    ⌥R       Capture screen region with Pointer"
echo "    ⌘W        Close the panel"
echo ""
echo "  Or run directly:"
echo "    node src/agent/pointer-drawer.js --text"
echo "    node src/agent/pointer-drawer.js --region"
echo ""

# ─── Verify panel works ────────────────────────────────────
if [[ -d "$ROOT/panel/pointer-panel.app" ]]; then
  echo "  Panel: ✓ ready ($(du -sh "$ROOT/panel/pointer-panel.app" | cut -f1))"
else
  echo "  Panel: ⚠  not found — run build first"
fi
echo ""
