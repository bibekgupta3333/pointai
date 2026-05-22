import { execSync, spawnSync } from "child_process";
import { createServer } from "../mcp-utils.js";
import { existsSync } from "fs";

const TOOLS = [
  {
    name: "get_cursor_context",
    description: "Get cursor position (X/Y), active application, and selected text on macOS",
    parameters: {}
  },
  {
    name: "get_mouse_position",
    description: "Get the current mouse cursor X/Y coordinates on screen",
    parameters: {}
  },
  {
    name: "capture_region",
    description: "Interactively select a screen region by dragging. Returns the screenshot path for vision analysis.",
    parameters: {
      sound: { type: "boolean", description: "Play capture sound", default: false }
    }
  },
  {
    name: "get_active_app",
    description: "Get the currently focused application name and bundle ID",
    parameters: {}
  },
  {
    name: "get_selected_text",
    description: "Read currently selected text from the active application",
    parameters: {}
  },
  {
    name: "screenshot",
    description: "Take a screenshot of the screen or a region",
    parameters: {
      region: { type: "string", description: "Optional region: 'screen', 'window', or 'selection'", default: "screen" }
    }
  },
  {
    name: "click",
    description: "Click at specified screen coordinates",
    parameters: {
      x: { type: "number", description: "X coordinate" },
      y: { type: "number", description: "Y coordinate" }
    }
  },
  {
    name: "type_text",
    description: "Type text at the current cursor position",
    parameters: {
      text: { type: "string", description: "Text to type" }
    }
  },
  {
    name: "press_keys",
    description: "Press keyboard shortcut (e.g., Command+C, Shift+Enter)",
    parameters: {
      keys: { type: "string", description: "Key combination, e.g. 'command+c', 'shift+enter'" }
    }
  },
  {
    name: "get_accessibility_info",
    description: "Get detailed accessibility info about the UI element under cursor",
    parameters: {}
  }
];

function runPython(script) {
  const proc = spawnSync("python3", ["-c", script], {
    encoding: "utf-8",
    timeout: 5000
  });
  return JSON.parse(proc.stdout.trim());
}

function runJXA(script) {
  const proc = spawnSync("osascript", ["-l", "JavaScript", "-"], {
    input: script,
    encoding: "utf-8",
    timeout: 5000
  });
  try {
    return JSON.parse(proc.stdout.trim());
  } catch {
    return { error: "JXA failed — may need Accessibility permissions", stderr: proc.stderr?.trim() };
  }
}

function getMousePosition() {
  const script = `
import json, Quartz
pos = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
print(json.dumps({'x': pos.x, 'y': pos.y}))
`;
  return runPython(script);
}

function getCursorContext() {
  const script = `
import json, subprocess, Quartz, AppKit
pos = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
ws = AppKit.NSWorkspace.sharedWorkspace()
app = ws.activeApplication()
appName = app.get('NSApplicationName', 'unknown')
bundleID = app.get('NSApplicationBundleIdentifier', 'unknown')
try:
    clip = subprocess.run(['pbpaste'], capture_output=True, text=True, timeout=3).stdout.strip()
except Exception:
    clip = ''
import datetime
print(json.dumps({
    'cursorX': pos.x, 'cursorY': pos.y,
    'activeApp': appName,
    'bundleID': bundleID,
    'selectedText': clip or '',
    'timestamp': datetime.datetime.now().isoformat()
}))
`;
  return runPython(script);
}

function getActiveApp() {
  const script = `
import json, AppKit
ws = AppKit.NSWorkspace.sharedWorkspace()
app = ws.activeApplication()
print(json.dumps({
    'name': app.get('NSApplicationName', 'unknown'),
    'bundleID': app.get('NSApplicationBundleIdentifier', 'unknown'),
    'visible': True
}))
`;
  return runPython(script);
}

function getSelectedText() {
  const script = `
import json, subprocess
try:
    clip = subprocess.run(['pbpaste'], capture_output=True, text=True, timeout=3).stdout.strip()
except Exception:
    clip = ''
print(json.dumps({'text': clip or ''}))
`;
  return runPython(script);
}

function doScreenshot(region) {
  const path = `/tmp/pointer-screenshot-${Date.now()}.png`;
  let cmd;
  switch (region) {
    case "window": cmd = `screencapture -l$(osascript -e 'tell app "System Events" to get id of first process whose frontmost is true') ${path}`; break;
    case "selection": cmd = `screencapture -i ${path}`; break;
    default: cmd = `screencapture -T0 ${path}`;
  }
  execSync(cmd, { timeout: 5000 });
  return { path, region };
}

function captureRegion(sound) {
  const path = `/tmp/pointer-region-${Date.now()}.png`;
  const flag = sound ? "" : "-x";
  execSync(`screencapture -i ${flag} ${path}`, { timeout: 60000 });
  if (!existsSync(path)) return { cancelled: true };
  return { path, width: null, height: null };
}

function doClick(x, y) {
  const script = `
import json, Quartz
pos = Quartz.CGPoint(${x}, ${y})
down = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseDown, pos, Quartz.kCGMouseButtonLeft)
Quartz.CGEventPost(Quartz.kCGHIDEventTap, down)
up = Quartz.CGEventCreateMouseEvent(None, Quartz.kCGEventLeftMouseUp, pos, Quartz.kCGMouseButtonLeft)
Quartz.CGEventPost(Quartz.kCGHIDEventTap, up)
print(json.dumps({'success': True, 'x': ${x}, 'y': ${y}}))
`;
  return runPython(script);
}

function doTypeText(text) {
  const script = `
import json, Quartz
txt = ${JSON.stringify(text)}
for ch in txt:
    event = Quartz.CGEventCreateKeyboardEvent(None, 0, True)
    chars = Quartz.CGEventKeyboardGetUnicodeString(event, 2, None)
    # Use CGEventKeyboardSetUnicodeString for each char
    import struct
    from Quartz import CGEventKeyboardSetUnicodeString
    for c in txt:
        e = Quartz.CGEventCreateKeyboardEvent(None, 0, True)
        Quartz.CGEventKeyboardSetUnicodeString(e, len(c.encode('utf-16-le'))//2, c)
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, e)
        e2 = Quartz.CGEventCreateKeyboardEvent(None, 0, False)
        Quartz.CGEventKeyboardSetUnicodeString(e2, len(c.encode('utf-16-le'))//2, c)
        Quartz.CGEventPost(Quartz.kCGHIDEventTap, e2)
print(json.dumps({'success': True}))
`;
  return runPython(script);
}

function doPressKeys(keys) {
  const script = `
import json, Quartz
keys = ${JSON.stringify(keys)}
parts = keys.lower().split('+')
key = parts[-1]
code_map = {
    'enter': 36, 'return': 36, 'tab': 48, 'escape': 53, 'space': 49,
    'backspace': 117, 'delete': 117, 'forwarddelete': 51,
    'up': 126, 'down': 125, 'left': 123, 'right': 124,
    'pageup': 116, 'pagedown': 121, 'home': 115, 'end': 119,
    'f1': 122, 'f2': 120, 'f3': 99, 'f4': 118, 'f5': 96, 'f6': 97,
    'f7': 98, 'f8': 100, 'f9': 101, 'f10': 109, 'f11': 103, 'f12': 111
}
mod_map = {
    'command': Quartz.kCGEventFlagMaskCommand,
    'cmd': Quartz.kCGEventFlagMaskCommand,
    'shift': Quartz.kCGEventFlagMaskShift,
    'option': Quartz.kCGEventFlagMaskAlternate,
    'alt': Quartz.kCGEventFlagMaskAlternate,
    'control': Quartz.kCGEventFlagMaskControl,
    'ctrl': Quartz.kCGEventFlagMaskControl
}
flags = 0
for m in parts[:-1]:
    if m in mod_map:
        flags |= mod_map[m]
code = code_map.get(key)
if code:
    down = Quartz.CGEventCreateKeyboardEvent(None, code, True)
    Quartz.CGEventSetFlags(down, flags)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, down)
    up = Quartz.CGEventCreateKeyboardEvent(None, code, False)
    Quartz.CGEventSetFlags(up, flags)
    Quartz.CGEventPost(Quartz.kCGHIDEventTap, up)
    print(json.dumps({'success': True}))
else:
    print(json.dumps({'success': False, 'error': f'unknown key: {key}'}))
`;
  return runPython(script);
}

function getAccessibilityInfo() {
  const script = `
import json, Quartz, AppKit
ws = AppKit.NSWorkspace.sharedWorkspace()
app = ws.activeApplication()
appName = app.get('NSApplicationName', 'unknown')
pos = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
print(json.dumps({
    'app': appName,
    'cursorX': pos.x,
    'cursorY': pos.y
}))
`;
  return runPython(script);
}

const handlers = {
  get_cursor_context: async () => ({ content: [{ type: "text", text: JSON.stringify(getCursorContext(), null, 2) }] }),
  get_mouse_position: async () => ({ content: [{ type: "text", text: JSON.stringify(getMousePosition(), null, 2) }] }),
  capture_region: async ({ sound = false } = {}) => {
    const result = captureRegion(sound);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  },
  get_active_app: async () => ({ content: [{ type: "text", text: JSON.stringify(getActiveApp(), null, 2) }] }),
  get_selected_text: async () => ({ content: [{ type: "text", text: JSON.stringify(getSelectedText(), null, 2) }] }),
  screenshot: async ({ region = "screen" } = {}) => {
    const result = doScreenshot(region);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  },
  click: async ({ x, y }) => {
    const result = doClick(x, y);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  },
  type_text: async ({ text }) => {
    const result = doTypeText(text);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  },
  press_keys: async ({ keys }) => {
    const result = doPressKeys(keys);
    return { content: [{ type: "text", text: JSON.stringify(result) }] };
  },
  get_accessibility_info: async () => ({ content: [{ type: "text", text: JSON.stringify(getAccessibilityInfo(), null, 2) }] })
};

createServer(TOOLS, handlers);
