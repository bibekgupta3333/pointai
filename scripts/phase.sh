#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PHASE_FILE="$ROOT/.phase"

PHASE_NAMES=(
  "0: Scaffold"
  "1: Rust Backend"
  "2: Frontend HTML/CSS/JS"
  "3: Configuration"
  "4: Agent Integration"
  "5: Build & Package"
  "6: Integration Testing"
  "7: Complete"
)

usage() {
  echo "Usage: bash scripts/phase.sh <command> [phase]"
  echo ""
  echo "Commands:"
  echo "  status              Show current phase and gate status"
  echo "  start <N>           Mark phase N as in progress"
  echo "  done <N>            Verify gate N, if pass → advance to N+1"
  echo "  verify <N>          Run gate N verification without advancing"
  echo "  set <N>             Force-set phase to N (for recovery)"
  echo "  reset               Reset phase to 0"
  echo ""
  echo "Examples:"
  echo "  bash scripts/phase.sh start 1    # Start phase 1"
  echo "  bash scripts/phase.sh done 1     # Verify + advance to phase 2"
  echo "  bash scripts/phase.sh status     # Show where we are"
  exit 0
}

load_phase() {
  if [[ -f "$PHASE_FILE" ]]; then
    source "$PHASE_FILE"
  else
    PHASE=0
    STATUS="pending"
  fi
}

save_phase() {
  cat > "$PHASE_FILE" <<EOF
PHASE=$PHASE
STATUS=$STATUS
EOF
}

show_status() {
  load_phase
  local name="${PHASE_NAMES[$PHASE]:-"Unknown ($PHASE)"}"
  echo "╔═══════════════════════════════════════════════╗"
  echo "║           Phase Progress                      ║"
  echo "╠═══════════════════════════════════════════════╣"
  echo "║  Current: Phase $PHASE — $name"
  echo "║  Status:  $STATUS"
  echo "╠═══════════════════════════════════════════════╣"
  for i in "${!PHASE_NAMES[@]}"; do
    local pname="${PHASE_NAMES[$i]}"
    if [[ "$i" -lt "$PHASE" ]]; then
      echo "║  ✅  $pname"
    elif [[ "$i" -eq "$PHASE" ]]; then
      if [[ "$STATUS" == "done" ]]; then
        echo "║  ✅  $pname  ← current (verified)"
      else
        echo "║  ◉  $pname  ← current"
      fi
    else
      echo "║  ○   $pname"
    fi
  done
  echo "╚═══════════════════════════════════════════════╝"

  if [[ "$STATUS" != "done" && "$PHASE" -gt 0 && "$PHASE" -lt 7 ]]; then
    echo ""
    echo "  Next action: bash scripts/phase.sh done $PHASE"
  fi
}

cmd_start() {
  local n="$1"
  load_phase
  PHASE="$n"
  STATUS="in_progress"
  save_phase
  echo "→ Phase $n started: ${PHASE_NAMES[$n]:-}"
  show_status
}

cmd_done() {
  local n="$1"
  load_phase

  if [[ "$PHASE" -ne "$n" ]]; then
    echo "⚠  Mismatch: .phase says Phase $PHASE but you asked to verify Phase $n"
    echo "   Run 'bash scripts/phase.sh set $n' first if intentional"
    exit 1
  fi

  echo "═══════════════════════════════════════════"
  echo "  Verifying Gate $n..."
  echo "═══════════════════════════════════════════"
  echo ""

  # Run the verification gate
  if bash "$ROOT/scripts/verify-panel.sh" "$n"; then
    echo ""
    echo "═══════════════════════════════════════════"
    echo "  ✅ Gate $n PASSED"
    echo "═══════════════════════════════════════════"
    PHASE=$((n + 1))
    STATUS="pending"
    save_phase
    echo ""
    echo "→ Advanced to Phase $PHASE: ${PHASE_NAMES[$PHASE]:-Complete}"
    echo ""
    show_status
  else
    echo ""
    echo "═══════════════════════════════════════════"
    echo "  ❌ Gate $n FAILED — fix issues and re-run:"
    echo "     bash scripts/phase.sh done $n"
    echo "═══════════════════════════════════════════"
    exit 1
  fi
}

cmd_verify() {
  local n="${1:-}"
  if [[ -z "$n" ]]; then
    load_phase
    n="$PHASE"
  fi
  echo "  Running Gate $n verification (read-only)..."
  bash "$ROOT/scripts/verify-panel.sh" "$n" || true
}

cmd_set() {
  load_phase
  PHASE="$1"
  STATUS="in_progress"
  save_phase
  echo "→ Phase force-set to $PHASE: ${PHASE_NAMES[$PHASE]:-}"
  show_status
}

cmd_reset() {
  PHASE=0
  STATUS="pending"
  save_phase
  echo "→ Phase reset to 0"
  show_status
}

# ─── Main ─────────────────────────────────────────────

COMMAND="${1:-help}"
case "$COMMAND" in
  status|st)   show_status ;;
  start)       cmd_start "${2:-}" ;;
  done)        cmd_done "${2:-}" ;;
  verify|v)    cmd_verify "${2:-}" ;;
  set)         cmd_set "${2:-}" ;;
  reset)       cmd_reset ;;
  help|--help) usage ;;
  *)
    echo "Unknown command: $COMMAND"
    usage
    ;;
esac
