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

function runJXA(script) {
  const proc = spawnSync("osascript", ["-l", "JavaScript", "-"], {
    input: script,
    encoding: "utf-8",
    timeout: 5000
  });
  return JSON.parse(proc.stdout.trim());
}

function getMousePosition() {
  const script = `
    (() => {
      const sys = Application("System Events");
      const loc = sys.mouseLocation();
      return JSON.stringify({ x: loc.x, y: loc.y });
    })();
  `;
  return runJXA(script);
}

function getCursorContext() {
  const script = `
    (() => {
      const sys = Application("System Events");
      const loc = sys.mouseLocation();
      const proc = sys.processes.whose({ frontmost: { "=": true } })[0];
      const appName = proc ? proc.name() : "unknown";
      const bundleID = proc ? proc.bundleIdentifier() : "unknown";
      let selectedText = "";
      try {
        const app = Application(appName);
        app.includeStandardAdditions = true;
        selectedText = app.selection();
      } catch (e) { selectedText = ""; }
      return JSON.stringify({
        cursorX: loc.x,
        cursorY: loc.y,
        activeApp: appName,
        bundleID: bundleID,
        selectedText: String(selectedText || ""),
        timestamp: new Date().toISOString()
      });
    })();
  `;
  return runJXA(script);
}

function getActiveApp() {
  const script = `
    (() => {
      const sys = Application("System Events");
      const proc = sys.processes.whose({ frontmost: { "=": true } })[0];
      return JSON.stringify({
        name: proc ? proc.name() : "unknown",
        bundleID: proc ? proc.bundleIdentifier() : "unknown",
        visible: proc ? proc.visible() : false
      });
    })();
  `;
  return runJXA(script);
}

function getSelectedText() {
  const script = `
    (() => {
      const sys = Application("System Events");
      const proc = sys.processes.whose({ frontmost: { "=": true } })[0];
      if (!proc) return JSON.stringify({ text: "" });
      const appName = proc.name();
      try {
        const app = Application(appName);
        app.includeStandardAdditions = true;
        const sel = app.selection();
        return JSON.stringify({ text: String(sel || "") });
      } catch (e) {
        return JSON.stringify({ text: "" });
      }
    })();
  `;
  return runJXA(script);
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
    (() => {
      const sys = Application("System Events");
      sys.clickAt({ x: ${x}, y: ${y} });
      return JSON.stringify({ success: true, x: ${x}, y: ${y} });
    })();
  `;
  return runJXA(script);
}

function doTypeText(text) {
  const script = `
    (() => {
      const sys = Application("System Events");
      sys.keystroke(${JSON.stringify(text)});
      return JSON.stringify({ success: true });
    })();
  `;
  return runJXA(script);
}

const SPECIAL_KEYS = {
  enter: 36, return: 36, tab: 48, escape: 53, space: 49,
  backspace: 117, delete: 117, forwarddelete: 51,
  up: 126, down: 125, left: 123, right: 124,
  pageup: 116, pagedown: 121, home: 115, end: 119,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97,
  f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111
};

function doPressKeys(keys) {
  const parts = keys.toLowerCase().split("+");
  const key = parts.pop();
  const modMap = { command: "command down", cmd: "command down", shift: "shift down", option: "option down", alt: "option down", control: "control down", ctrl: "control down" };
  const using = parts.map(m => modMap[m] || m);
  const code = SPECIAL_KEYS[key];
  const usingExpr = using.length > 0 ? `, { using: [${using.map(u => JSON.stringify(u)).join(", ")}] }` : "";
  const script = code !== undefined
    ? `(() => { const sys = Application("System Events"); sys.keyCode(${code}${usingExpr}); return JSON.stringify({ success: true }); })();`
    : `(() => { const sys = Application("System Events"); sys.keystroke(${JSON.stringify(key)}${usingExpr}); return JSON.stringify({ success: true }); })();`;
  return runJXA(script);
}

function getAccessibilityInfo() {
  const script = `
    (() => {
      const sys = Application("System Events");
      const proc = sys.processes.whose({ frontmost: { "=": true } })[0];
      if (!proc) return JSON.stringify({ error: "no frontmost process" });
      const win = proc.windows[0];
      if (!win) return JSON.stringify({ error: "no window" });
      const info = {
        app: proc.name(),
        windowTitle: win.title(),
        focusedElement: null
      };
      try { info.focusedElement = String(win.focusedAttribute()); } catch (e) {}
      return JSON.stringify(info);
    })();
  `;
  return runJXA(script);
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
