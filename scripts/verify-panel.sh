#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PASS=0
FAIL=0

pass() { PASS=$((PASS+1)); echo "  \u2713 $1"; }
fail() { FAIL=$((FAIL+1)); echo "  \u2717 $1"; }
sep()  { echo "  ---"; }
header() { echo ""; echo "=== $1 ==="; }

ask() {
  echo "  [visual] $1"
  echo "  \u2192 Does it look correct? (y/N): "
  read -r ans
  [[ "$ans" == "y" || "$ans" == "Y" ]] && pass "$1" || fail "$1"
}

gate_0() {
  header "Gate 0: Build Verification"

  if (cd "$ROOT/src-tauri" && cargo check &>/dev/null); then
    pass "cargo check succeeds"
  else
    fail "cargo check fails"
  fi

  if (cd "$ROOT/src-tauri" && cargo test -q &>/dev/null); then
    pass "cargo test passes"
  else
    fail "cargo test fails"
  fi

  if (cd "$ROOT" && npm run typecheck -s &>/dev/null); then
    pass "TypeScript typecheck passes"
  else
    fail "TypeScript typecheck fails"
  fi

  if (cd "$ROOT" && npm run panel:build &>/dev/null); then
    pass "Vite build succeeds"
  else
    fail "Vite build fails"
  fi
}

gate_1() {
  header "Gate 1: Backend Verification"

  if (cd "$ROOT/src-tauri" && cargo build --release &>/dev/null); then
    pass "Release binary compiles"
  else
    fail "Release binary compiles"
  fi

  if grep -q '"csp"' "$ROOT/src-tauri/tauri.conf.json" && \
     grep -q "default-src" "$ROOT/src-tauri/tauri.conf.json"; then
    pass "CSP is configured"
  else
    fail "CSP is not configured"
  fi

  if [[ -f "$ROOT/src-tauri/src/commands.rs" ]] && \
     ! grep -q "check_mtime" "$ROOT/src-tauri/src/lib.rs"; then
    pass "Legacy file commands removed from handler"
  else
    fail "Legacy file commands still registered"
  fi
}

gate_2() {
  header "Gate 2: Window & Panel Verification"

  ask "Window is frameless (no titlebar, no resize handles)"

  ask "Window stays above all other apps"

  ask "Window opens at cursor position (not defaulting to 0,0)"

  ask "Panel background is translucent glass effect"

  ask "Resizing panel (mini mode toggle) works smoothly"

  ask "No red errors in DevTools console"
}

gate_3() {
  header "Gate 3: Conversation Verification"

  ask "Empty state shows keyboard shortcut hints"

  ask "After replay, context card shows app + selection preview"

  ask "Composer shows context-aware placeholder"

  ask "Enter sends message, Shift+Enter adds newline"

  ask "Cancel button appears during provider streaming"

  ask "Suggested action chips appear after response"

  ask "Error card shows plain-language message with retry/dismiss"
}

gate_4() {
  header "Gate 4: End-to-End Flow"

  echo "  These tests require the full hotkey flow to be active."
  echo ""

  ask "Select text in any app \u2192 Option+Space \u2192 panel opens \u2192 provider responds"

  ask "Type follow-up in composer \u2192 response streams in"

  ask "Replay (open panel) \u2192 previous conversation restored"

  ask "Esc collapses to mini mode; Esc again restores"

  ask "Cmd+W closes panel cleanly, no zombie processes"

  echo "  Cleanup check:"
  if pgrep -f "pointer-panel" &>/dev/null 2>&1; then
    echo "  Warning: pointer-panel process still running"
  else
    pass "No orphaned pointer-panel processes"
  fi
}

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

echo ""
echo "=============================="
echo "  Passed: $PASS    Failed: $FAIL"
echo "=============================="
[[ "$FAIL" -eq 0 ]]
