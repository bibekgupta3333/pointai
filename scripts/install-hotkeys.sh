#!/bin/bash
# install-hotkeys.sh
# Installs all Pointer Agent macOS Services for hotkey activation.
#
# Services installed:
#   1. Drawer Text      — selected text → opencode → floating drawer at cursor
#   2. Drawer Region    — drag area → opencode → floating drawer with image
#   3. Ask Pointer      — explains selected text (terminal)
#   4. Explain Region   — analyzes a screen area by dragging (terminal)
#   5. Quick Capture    — drag to capture region silently (terminal)
#   6. Replay Drawer    — re-open the last drawer result
#
# After install, assign keyboard shortcuts in System Settings.

set -e

POINTER_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICES_DIR="$HOME/Library/Services"

install_service() {
  local name="$1"
  local menu_title="$2"
  local send_types="$3"
  local script_cmd="$4"
  local bundle_id="$5"

  local dir="$SERVICES_DIR/$name.workflow/Contents"
  mkdir -p "$dir"

  cat > "$dir/Info.plist" << PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>NSServices</key>
	<array>
		<dict>
			<key>NSMenuItem</key>
			<dict>
				<key>default</key>
				<string>${menu_title}</string>
			</dict>
			<key>NSMessage</key>
			<string>runWorkflowAsService</string>
			<key>NSRequiredContext</key>
			<dict>
				<key>NSApplicationIdentifier</key>
				<string></string>
			</dict>
			<key>NSSendTypes</key>
			<array>
				<string>${send_types}</string>
			</array>
		</dict>
	</array>
	<key>CFBundleIdentifier</key>
	<string>${bundle_id}</string>
	<key>CFBundleName</key>
	<string>${menu_title}</string>
	<key>CFBundleVersion</key>
	<string>1</string>
</dict>
PLIST

  cat > "$dir/document.wflow" << WFLOW
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>AMApplicationBuild</key>
	<string></string>
	<key>AMApplicationVersion</key>
	<string></string>
	<key>AMDocumentVersion</key>
	<string>2</string>
	<key>actions</key>
	<array>
		<dict>
			<key>action</key>
			<dict>
				<key>AMAccepts</key>
				<dict>
					<key>Container</key>
					<string>List</string>
					<key>Optional</key>
					<true/>
					<key>Types</key>
					<array>
						<dict>
							<key>Type</key>
							<string>${send_types}</string>
						</dict>
					</array>
				</dict>
				<key>AMActionVersion</key>
				<string>1.0</string>
				<key>AMApplication</key>
				<string></string>
				<key>AMParameterProperties</key>
				<dict>
					<key>COMMAND_STRING</key>
					<dict>
						<key>attributes</key>
						<dict/>
						<key>value</key>
						<string>${script_cmd}</string>
					</dict>
					<key>inputMethod</key>
					<dict>
						<key>attributes</key>
						<dict/>
						<key>value</key>
						<string>to stdin</string>
					</dict>
				</dict>
			</dict>
			<key>actionUUID</key>
			<string>$(uuidgen)</string>
		</dict>
	</array>
	<key>validated</key>
	<true/>
</dict>
WFLOW

  echo "  ✓ Installed: $menu_title"
}

echo ""
echo "  Pointer Agent — macOS Hotkey Service Installer"
echo "  ──────────────────────────────────────────────────"
echo ""

# ── Service 1: Drawer Text (selected text → floating drawer) ────────
install_service \
  "PointerDrawerText" \
  "Pointer Drawer" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer-drawer.js --text && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.drawertext"

# ── Service 2: Drawer Region (drag area → floating drawer) ──────────
install_service \
  "PointerDrawerRegion" \
  "Pointer Drawer Region" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer-drawer.js --region && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.drawerregion"

# ── Service 3: Drawer with Codex ─────────────────────────────────────
install_service \
  "PointerDrawerCodex" \
  "Pointer Drawer (Codex)" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer-drawer.js --agent codex && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.drawercodex"

# ── Service 4: Replay Drawer (re-open last result) ───────────────────
install_service \
  "PointerReplayDrawer" \
  "Replay Pointer Drawer" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer-drawer.js --replay && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.replaydrawer"

# ── Service 5: Ask Pointer (terminal, selected text) ─────────────────
install_service \
  "AskPointer" \
  "Ask Pointer (Terminal)" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer.js \\\"explain: \$POPUP_TEXT\\\" && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.askpointer"

# ── Service 6: Explain Region (terminal, area capture) ────────────────
install_service \
  "ExplainRegion" \
  "Explain Screen Region (Terminal)" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer-select.js --region && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.explainregion"

# ── Service 7: Quick Capture (region, silent) ────────────────────────
install_service \
  "QuickCapture" \
  "Quick Capture Region (Terminal)" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && osascript -e 'tell app \"Terminal\" to do script \"cd \\\"$POINTER_DIR\\\" && node agent/pointer-select.js --region && echo --- && read -n 1\"' > /dev/null 2>&1 &" \
  "com.pointer-agent.quickcapture"

# Register all services
/System/Library/CoreServices/pbs -flush

echo ""
echo "  ──────────────────────────────────────────────────"
echo "  Installation complete!"
echo ""
echo "  Enable keyboard shortcuts:"
echo "    System Settings → Keyboard → Keyboard Shortcuts → Services"
echo ""
echo "  Suggested shortcuts:"
echo ""
echo "    Pointer Drawer              →  Option+Shift+D   (text → floating drawer)"
echo "    Pointer Drawer Region       →  Option+Shift+R   (region → floating drawer)"
echo "    Pointer Drawer (Codex)      →  Option+Shift+X   (via Codex CLI)"
echo "    Replay Pointer Drawer       →  Option+Shift+L   (re-open last)"
echo ""
echo "    Ask Pointer (Terminal)      →  Option+Shift+P   (text → terminal)"
echo "    Explain Screen Region       →  Option+Shift+E   (region → terminal)"
echo "    Quick Capture Region        →  Option+Shift+C   (silent region)"
echo ""
echo "  Usage:"
echo "    Option+Shift+D  → selects text → opencode processes → floating drawer appears"
echo "    Option+Shift+R  → drag area → opencode processes → floating drawer with image"
echo "    Option+Shift+L  → re-opens the last drawer result"
echo ""
