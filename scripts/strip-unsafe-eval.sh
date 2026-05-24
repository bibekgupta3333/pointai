#!/usr/bin/env bash
# Strip 'unsafe-eval' from tauri.conf.json CSP for production builds.
# Usage: ./scripts/strip-unsafe-eval.sh [apply|restore]
set -euo pipefail

CONFIG="src-tauri/tauri.conf.json"
BACKUP="${CONFIG}.bak"

case "${1:-apply}" in
  apply)
    if grep -q "'unsafe-eval'" "$CONFIG"; then
      cp "$CONFIG" "$BACKUP"
      sed -i '' "s/ 'unsafe-eval'//g" "$CONFIG"
      echo "✓ Stripped 'unsafe-eval' from $CONFIG (backup at $BACKUP)"
    else
      echo "No 'unsafe-eval' found in $CONFIG — nothing to do"
    fi
    ;;
  restore)
    if [ -f "$BACKUP" ]; then
      mv "$BACKUP" "$CONFIG"
      echo "✓ Restored original $CONFIG from backup"
    else
      echo "No backup found at $BACKUP"
    fi
    ;;
  *)
    echo "Usage: $0 [apply|restore]"
    exit 1
    ;;
esac
