#!/bin/bash
# install-hotkeys.sh
# Installs Pointer's two recommended macOS Services for hotkey activation.
#
# Recommended shortcuts:
#   Ask Pointer      — Option+Space  (selected text/clipboard → drawer)
#   Capture Region   — Option+R      (drag region → drawer)
#
# After install, assign keyboard shortcuts in System Settings if you are not
# using skhd. scripts/install.sh configures skhd automatically.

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
</plist>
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
</plist>
WFLOW

  echo "  ✓ Installed: $menu_title"
}

echo ""
echo "  Pointer — macOS Hotkey Service Installer"
echo "  ──────────────────────────────────────────────────"
echo ""

install_service \
  "PointerAsk" \
  "Ask Pointer" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && node src/agent/pointer-drawer.js --text > /tmp/pointer-ask.log 2>&1 &" \
  "com.pointer.ask"

install_service \
  "PointerCaptureRegion" \
  "Capture Region with Pointer" \
  "NSStringPboardType" \
  "cd \"$POINTER_DIR\" && node src/agent/pointer-drawer.js --region > /tmp/pointer-region.log 2>&1 &" \
  "com.pointer.capture-region"

/System/Library/CoreServices/pbs -flush

echo ""
echo "  ──────────────────────────────────────────────────"
echo "  Installation complete!"
echo ""
echo "  Recommended shortcuts:"
echo "    Ask Pointer             →  Option+Space"
echo "    Capture Region          →  Option+R"
echo ""
echo "  If not using skhd, assign them in:"
echo "    System Settings → Keyboard → Keyboard Shortcuts → Services"
echo ""
echo "  Usage:"
echo "    ⌥Space  → selected text/clipboard → floating Pointer panel"
echo "    ⌥R      → drag region → floating Pointer panel"
echo ""
