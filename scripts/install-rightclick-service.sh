#!/bin/bash
# install-rightclick-service.sh
# Installs "Ask Pointer" into the macOS right-click context menu.
# After install: select text → right-click → Services → Ask Pointer

set -e

POINTER_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SERVICE_NAME="AskPointer"
WORKFLOW_DIR="$HOME/Library/Services/$SERVICE_NAME.workflow"
WORKFLOW_CONTENTS="$WORKFLOW_DIR/Contents"

echo "Installing 'Ask Pointer' right-click service..."

mkdir -p "$WORKFLOW_CONTENTS"

# -- Info.plist --
cat > "$WORKFLOW_CONTENTS/Info.plist" << PLIST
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
				<string>Ask Pointer</string>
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
				<string>NSStringPboardType</string>
			</array>
		</dict>
	</array>
	<key>CFBundleIdentifier</key>
	<string>com.pointer-agent.rightclick</string>
	<key>CFBundleName</key>
	<string>Ask Pointer</string>
	<key>CFBundleVersion</key>
	<string>1</string>
</dict>
</plist>
PLIST

# -- document.wflow (the Automator workflow) --
cat > "$WORKFLOW_CONTENTS/document.wflow" << WFLOW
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
							<string>NSStringPboardType</string>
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
						<string>cd "$POINTER_DIR" && node src/agent/pointer.js "explain: \$POPUP_TEXT"</string>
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

# Register the service
/System/Library/CoreServices/pbs -flush

echo ""
echo "  Installed to: $WORKFLOW_DIR"
echo ""
echo "  Next steps:"
echo "    1. Open System Settings → Keyboard → Keyboard Shortcuts → Services"
echo "    2. Find 'Ask Pointer' under Text"
echo "    3. Enable it (check the box)"
echo "    4. Set a keyboard shortcut if desired"
echo ""
echo "  Usage:"
echo "    Select any text → Right-click → Services → Ask Pointer"
echo "    Or:  Select text → press your assigned keyboard shortcut"
echo ""
echo "  Done!"
