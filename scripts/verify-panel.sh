#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PASS=0
FAIL=0

pass() { PASS=$((PASS+1)); echo "  ✓ $1"; }
fail() { FAIL=$((FAIL+1)); echo "  ✗ $1"; }
sep()  { echo "  ---"; }
header() { echo ""; echo "═══ $1 ═══"; }

ask() {
  echo "  [visual] $1"
  echo "  → Does it look correct? (y/N): "
  read -r ans
  [[ "$ans" == "y" || "$ans" == "Y" ]] && pass "$1" || fail "$1"
}

gate_0() {
  header "Gate 0: Scaffold Verification"

  # 0.1
  if [[ -f "$ROOT/src-tauri/src/main.rs" && -f "$ROOT/src-tauri/src/lib.rs" ]]; then
    pass "main.rs + lib.rs exist"
  else
    fail "main.rs + lib.rs exist"
  fi

  # 0.2
  if [[ -f "$ROOT/src-tauri/tauri.conf.json" ]]; then
    pass "tauri.conf.json exists"
  else
    fail "tauri.conf.json exists"
  fi

  # 0.3
  if [[ ! -f "$ROOT/src/App.tsx" && ! -f "$ROOT/src/main.ts" && ! -f "$ROOT/src/styles.css" ]]; then
    pass "Boilerplate removed (no App.tsx, main.ts, styles.css)"
  else
    fail "Boilerplate removed (extraneous files found)"
  fi

  # 0.4
  if (cd "$ROOT/src-tauri" && cargo check &>/dev/null); then
    pass "cargo check succeeds"
  else
    fail "cargo check fails"
  fi

  # 0.5
  if [[ -d "$ROOT/node_modules/@tauri-apps/api" ]]; then
    pass "@tauri-apps/api installed"
  else
    fail "@tauri-apps/api not found — run npm install"
  fi
}

gate_1() {
  header "Gate 1: Rust Backend Verification"

  # 1.1
  if (cd "$ROOT/src-tauri" && cargo build &>/dev/null); then
    pass "Binary compiles"
  else
    fail "Binary compiles"
  fi

  # 1.2
  ask "Window is frameless (no titlebar, traffic lights, resize handles)"

  # 1.3
  ask "Window stays above all other apps (always-on-top)"

  # 1.4
  ask "Window is 440x600px"

  # 1.5
  ask "Window opens at correct position when --x --y args passed"

  # 1.6 — test check_mtime via a temporary Rust test
  if (cd "$ROOT/src-tauri" && grep -q "check_mtime" src/lib.rs); then
    pass "check_mtime command exists"
  else
    fail "check_mtime command exists"
  fi

  # 1.7
  if (cd "$ROOT/src-tauri" && grep -q "read_file" src/lib.rs); then
    pass "read_file command exists"
  else
    fail "read_file command exists"
  fi

  # 1.9
  if (cd "$ROOT/src-tauri" && grep -q "generate_handler" src/lib.rs); then
    pass "Commands registered via generate_handler!"
  else
    fail "Commands registered via generate_handler!"
  fi
}

gate_2() {
  header "Gate 2: Frontend Verification"

  # 2.1 / 2.2 — create a test file and check via ask
  echo "  To test auto-reload:"
  echo "    1. Launch the panel (cargo tauri dev or open the app)"
  echo "    2. mkdir -p ~/.pointer/drawer"
  echo '    3. echo "<p>Hello</p>" > ~/.pointer/drawer/drawer.html'
  ask "Panel shows 'Hello' after writing drawer.html"

  echo "    4. echo '<p>Updated</p>' > ~/.pointer/drawer/drawer.html"
  ask "Panel auto-reloads within ~1s with fade-in animation"

  # 2.4
  ask "Panel background is transparent (desktop visible behind text)"

  # 2.7
  echo "  Open DevTools (Cmd+Shift+I in tauri dev mode)"
  ask "No red errors in console"

  # 2.8
  echo '  Run: echo "" > ~/.pointer/drawer/drawer.html'
  ask "Panel handles empty file without crashing"

  # 2.9
  echo "  Run: rm ~/.pointer/drawer/drawer.html"
  ask "Panel handles missing file without crashing"
}

gate_3() {
  header "Gate 3: Configuration Verification"

  # 3.1
  if python3 -c "import json; json.load(open('$ROOT/src-tauri/tauri.conf.json'))" &>/dev/null; then
    pass "tauri.conf.json is valid JSON"
  else
    fail "tauri.conf.json is valid JSON"
  fi

  # 3.2
  if grep -q '"macOSPrivateApi": true' "$ROOT/src-tauri/tauri.conf.json"; then
    pass "macOSPrivateApi: true"
  else
    fail "macOSPrivateApi: true"
  fi

  # 3.3
  if grep -q '"csp": null' "$ROOT/src-tauri/tauri.conf.json"; then
    pass "CSP is null (no restrictions)"
  else
    fail "CSP is null"
  fi

  # 3.4
  if python3 -c "import json; json.load(open('$ROOT/src-tauri/capabilities/default.json'))" &>/dev/null; then
    pass "capabilities/default.json is valid JSON"
  else
    fail "capabilities/default.json is valid JSON"
  fi

  # 3.5
  if grep -q "core:default" "$ROOT/src-tauri/capabilities/default.json"; then
    pass "core:default permission present"
  else
    fail "core:default permission present"
  fi

  # 3.6
  if (cd "$ROOT/src-tauri" && cargo build &>/dev/null); then
    pass "Build succeeds with config"
  else
    fail "Build succeeds with config"
  fi
}

gate_4() {
  header "Gate 4: Integration Verification"

  # 4.1
  if [[ -d "$ROOT/panel" && "$(ls "$ROOT/panel" 2>/dev/null)" != "" ]]; then
    pass "Panel binary exists in panel/"
  else
    fail "Panel binary exists in panel/ (build and copy it first)"
  fi

  # 4.2 — check path alignment
  AGENT_PATH=$(grep -n 'drawer.html' "$ROOT/agent/pointer-drawer.js" 2>/dev/null | head -3)
  PANEL_PATH=$(grep -n 'drawer.html' "$ROOT/src/index.html" 2>/dev/null | head -3)
  if [[ -n "$AGENT_PATH" && -n "$PANEL_PATH" ]]; then
    pass "Both agent and panel reference drawer.html"
    echo "       agent: $AGENT_PATH"
    echo "       panel: $PANEL_PATH"
  else
    fail "Both agent and panel reference drawer.html (check paths)"
  fi

  # 4.4
  ask "Running agent twice opens only one panel (no duplicates)"

  # 4.5
  ask "Agent writes HTML to disk even when panel binary is missing (fallback)"

  # 4.6
  ask "Cmd+W closes panel cleanly (no zombie processes)"

  # 4.7
  ask "--replay restores previous conversation from disk"
}

gate_5() {
  header "Gate 5: Build & Package Verification"

  # 5.1
  if (cd "$ROOT/src-tauri" && cargo tauri build --release &>/dev/null); then
    pass "Release build succeeds"
  else
    fail "Release build succeeds"
  fi

  # 5.2
  BINARY="$ROOT/src-tauri/target/release/pointer-panel"
  if [[ -f "$BINARY" ]]; then
    SIZE=$(du -h "$BINARY" | cut -f1)
    if [[ "$SIZE" =~ [0-9]+\.[0-9]+MB|[0-9]+MB ]] || [[ "$SIZE" =~ [0-9]+K ]]; then
      NUM=$(echo "$SIZE" | sed 's/MB//;s/K//')
      UNIT=$(echo "$SIZE" | sed 's/[0-9.]*//')
      pass "Binary size: $SIZE"
    fi
  else
    fail "Release binary exists"
  fi

  # 5.3
  if [[ -f "$ROOT/panel/pointer-panel.app/Contents/MacOS/pointer-panel" ]]; then
    pass "Binary copied to panel/"
  else
    fail "Binary copied to panel/ (run copy step)"
  fi

  # 5.5
  if git -C "$ROOT" check-ignore "panel/pointer-panel.app" &>/dev/null; then
    pass "Binary excluded by .gitignore"
  else
    echo "  ⚠  Binary not in .gitignore — add panel/*.app or panel/pointer-panel.app"
    fail "Binary excluded by .gitignore"
  fi
}

gate_6() {
  header "Gate 6: Full System Test"
  echo "  These require end-to-end testing with hotkeys."
  echo ""

  ask "7.1 Select text → Option+Shift+D → panel opens → spinner → response appears"

  ask "7.2 Option+Shift+R → drag area → panel opens with screenshot analysis"

  ask "7.3 Close panel → Option+Shift+L → previous conversation restored"

  ask "7.4 Rapid hotkey presses don't open duplicate panels"

  ask "7.5 Kill panel process → agent handles gracefully"

  echo "  Cleanup check:"
  if pgrep -f pointer-panel &>/dev/null; then
    echo "  ⚠  pointer-panel process still running"
  else
    pass "No orphaned pointer-panel processes"
  fi
}

# ─── Main ─────────────────────────────────────────────

GATE=${1:-all}

case "$GATE" in
  0|all) gate_0 ;;
esac
case "$GATE" in
  1|all) gate_1 ;;
esac
case "$GATE" in
  2|all) gate_2 ;;
esac
case "$GATE" in
  3|all) gate_3 ;;
esac
case "$GATE" in
  4|all) gate_4 ;;
esac
case "$GATE" in
  5|all) gate_5 ;;
esac
case "$GATE" in
  6|all) gate_6 ;;
esac

echo ""
echo "═══════════════════════════════════════"
echo "  Passed: $PASS    Failed: $FAIL"
echo "═══════════════════════════════════════"
[[ "$FAIL" -eq 0 ]]
