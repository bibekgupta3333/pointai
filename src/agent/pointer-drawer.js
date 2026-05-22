#!/usr/bin/env node
// pointer-drawer.js — Captures desktop context, sends to opencode/Codex,
// opens a floating result drawer at the cursor position.
//
// Usage:
//   node src/agent/pointer-drawer.js                    → auto-detect (text or region)
//   node src/agent/pointer-drawer.js --text             → force text mode
//   node src/agent/pointer-drawer.js --region           → force region capture
//   node src/agent/pointer-drawer.js --agent opencode   → use opencode (default)
//   node src/agent/pointer-drawer.js --agent codex      → use Codex CLI
//   node src/agent/pointer-drawer.js --replay           → re-open last result

import { spawnSync, spawn } from "child_process";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { homedir } from "os";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { PointerBuffer } from "./pointer-buffer.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

const ARGS = process.argv.slice(2);
const MODE = ARGS.includes("--region") ? "region"
  : ARGS.includes("--text") ? "text"
  : ARGS.includes("--replay") ? "replay"
  : "auto";
const AGENT = ARGS.includes("--agent")
  ? ARGS[ARGS.indexOf("--agent") + 1] || "opencode"
  : "opencode";

const DRAWER_DIR = `${homedir()}/.pointer/drawer`;
const RESULT_FILE = `${DRAWER_DIR}/last-result.json`;
const HTML_FILE = `${DRAWER_DIR}/drawer.html`;

const buffer = new PointerBuffer();

mkdirSync(DRAWER_DIR, { recursive: true });

function captureContext() {
  // Get clipboard (selected or copied text)
  const clipProc = spawnSync("pbpaste", [], {
    encoding: "utf-8",
    timeout: 3000
  });
  const selectedText = stripAnsi(clipProc.stdout ?? "");

  // Get cursor position using osascript
  const posProc = spawnSync("osascript", ["-e", "return (mouse location as text)"], {
    encoding: "utf-8",
    timeout: 2000
  });
  let cursorX = 0, cursorY = 0;
  try {
    const locStr = posProc.stdout?.trim() || "{0, 0}";
    const coords = locStr.match(/\\d+/g) || [0, 0];
    cursorX = Number(coords[0]) || 0;
    cursorY = Number(coords[1]) || 0;
  } catch (e) {
    // Use default 0,0
  }

  // Get active app
  const appProc = spawnSync("osascript", [
    "-e",
    'tell application "System Events" to get name of first application process whose frontmost is true'
  ], {
    encoding: "utf-8",
    timeout: 2000
  });
  const activeApp = appProc.stdout?.trim() || "Unknown";

  return {
    cursorX,
    cursorY,
    activeApp,
    selectedText
  };
}

function captureRegion() {
  const path = `/tmp/pointer-drawer-region-${Date.now()}.png`;
  const proc = spawnSync("screencapture", ["-i", path], {
    timeout: 60000, stdio: "inherit"
  });
  try {
    const stat = readFileSync(path);
    if (stat.length === 0) return null;
    return path;
  } catch { return null; }
}

function stripAnsi(str) {
  return str.replace(/\u001b\[[0-9;]*[a-zA-Z]/g, "").replace(/\u001b\][0-9;]*\u0007/g, "").trim();
}

function cleanOutput(raw) {
  let text = stripAnsi(raw || "");
  // Remove tool-permission noise lines
  text = text.split("\n").filter(l => {
    if (l.includes("permission requested") || l.includes("auto-rejecting")) return false;
    if (l.includes("permission rejected") || l.includes("The user rejected permission")) return false;
    if (l.match(/^[⚙✗!▶]/)) return false;
    if (l.match(/^·/)) return false;
    return true;
  }).join("\n").trim();
  // If only ANSI/control chars remain, show nothing
  if (text.replace(/[\u001b\u009b]/g, "").trim().length < 3) return "";
  return text;
}

function opencodeQuery(query) {
  console.log(`  Sending to ${AGENT}...`);
  const start = Date.now();
  const proc = spawnSync("opencode", ["run", query], {
    encoding: "utf-8", timeout: 120000, maxBuffer: 10 * 1024 * 1024
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  let output = cleanOutput(proc.stdout) || cleanOutput(proc.stderr) || "";
  if (!output && proc.status !== 0) {
    output = `The provider returned an error. Check your terminal for details.`;
  }
  if (!output) output = "(no response)";
  return { output, elapsed };
}

function codexQuery(query) {
  console.log(`  Sending to ${AGENT}...`);
  const start = Date.now();
  const proc = spawnSync("codex", ["-p", query], {
    encoding: "utf-8", timeout: 120000, maxBuffer: 10 * 1024 * 1024
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  let output = cleanOutput(proc.stdout) || cleanOutput(proc.stderr) || "";
  if (!output && proc.status !== 0) {
    output = `The provider returned an error. Check your terminal for details.`;
  }
  if (!output) output = "(no response)";
  return { output, elapsed };
}

function buildProcessingHTML() {
  return `<!doctype html><html lang="en"><head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pointer</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:-apple-system,"SF Pro Text",sans-serif;background:rgba(28,28,30,0.85);backdrop-filter:blur(40px);-webkit-backdrop-filter:blur(40px);color:#f5f5f7;width:420px;padding:14px;-webkit-font-smoothing:antialiased}
@keyframes spin{to{transform:rotate(360deg)}}
.spinner{width:18px;height:18px;border:2px solid rgba(255,255,255,0.06);border-top-color:#007aff;border-radius:50%;animation:spin 0.8s linear infinite;margin:0 auto 8px}
.center{text-align:center;margin-top:48px}
.label{color:#6e6e73;font-size:12px}
</style></head><body>
<div class="center"><div class="spinner"></div><div class="label">Processing via ${AGENT}...</div></div>
</body></html>`;
}

function isPanelRunning() {
  const proc = spawnSync("pgrep", ["-f", "pointer-panel"], { encoding: "utf-8", timeout: 3000 });
  return proc.stdout && proc.stdout.trim().length > 0;
}

function spawnPanel(x, y) {
  const panelPath = join(__dirname, "..", "..", "panel", "pointer-panel.app");
  if (!existsSync(panelPath)) {
    console.log("  [panel] pointer-panel.app not found at", panelPath);
    console.log("  [panel] Run: cd src-tauri && cargo tauri build --release");
    console.log("  [panel] Then: cp -r src-tauri/target/release/pointer-panel.app panel/");
    return false;
  }
  if (isPanelRunning()) {
    console.log(`  [panel] Already running at (${x}, ${y}) — writing content`);
    return true;
  }
  const proc = spawn("open", [panelPath, "--args", "--x", String(x), "--y", String(y)], {
    detached: true, stdio: "ignore"
  });
  proc.unref();
  console.log(`  [panel] Launched at (${x}, ${y})`);
  return true;
}

function openDrawer(html, x, y) {
  writeFileSync(HTML_FILE, html, "utf-8");
  spawnPanel(x, y);
}

function showProcessing(x, y) {
  const html = buildProcessingHTML();
  openDrawer(html, x, y);
}

function loadLastResult() {
  if (!existsSync(RESULT_FILE)) {
    console.log("  No previous result found.");
    process.exit(0);
  }
  const last = JSON.parse(readFileSync(RESULT_FILE, "utf-8"));
  console.log(`  Re-opening drawer from ${last.timestamp}`);
  const html = buildResultHTML(last.context, last.regionPath, last.result);
  openDrawer(html, last.context.cursorX, last.context.cursorY);
}

function main() {
  console.log(`\n  Pointer Drawer\n  ${"─".repeat(50)}`);

  if (MODE === "replay") { loadLastResult(); return; }

  const context = captureContext();
  console.log(`  App:   ${context.activeApp}`);
  console.log(`  Mouse: ${context.cursorX}, ${context.cursorY}`);

  let regionPath = null;
  if (MODE === "region" || (MODE === "auto" && !context.selectedText)) {
    console.log(`  Mode:  Region capture\n`);
    regionPath = captureRegion();
    if (!regionPath) { console.log("  Cancelled.\n"); process.exit(0); }
    console.log(`  Region: ${regionPath}\n`);
    const regionData = readFileSync(regionPath);
    const key = `region-${Date.now()}.png`;
    buffer.write(key, regionData, { type: "region", app: context.activeApp, source: regionPath });
  } else {
    const src = context.selectedText ? "selection" : "clipboard";
    if (!context.selectedText) {
      const proc = spawnSync("pbpaste", [], { encoding: "utf-8", timeout: 3000 });
      context.selectedText = stripAnsi(proc.stdout ?? "");
    }
    if (!context.selectedText) {
      console.log("  No text selected or in clipboard. Select text and try again.\n");
      process.exit(1);
    }
    console.log(`  Mode:  Text (from ${src})\n`);
  }

  if (!context.selectedText && !regionPath) {
    console.log("  No context captured. Select text or capture a region first.\n");
    process.exit(1);
  }

  const cleanText = stripAnsi(context.selectedText || "");
  const query = cleanText
    ? `Analyze this text without using any tools, screenshots, or external commands. Just explain:\n\n${cleanText.slice(0, 2000)}`
    : "No context was provided. Ask the user what they need help with.";

  showProcessing(context.cursorX, context.cursorY);

  let result;
  if (AGENT === "codex") result = codexQuery(query);
  else result = opencodeQuery(query);

  const payload = { timestamp: new Date().toISOString(), context, regionPath, result };
  writeFileSync(RESULT_FILE, JSON.stringify(payload, null, 2), "utf-8");
  buffer.write(`conversation-${Date.now()}.json`, JSON.stringify(payload), { type: "conversation", app: context.activeApp });

  // Signal completion so the panel picks up last-result.json
  const PANEL_SIGNAL = "<!doctype html><html><body data-status='done'></body></html>";
  writeFileSync(HTML_FILE, PANEL_SIGNAL, "utf-8");

  console.log(`  ${"─".repeat(50)}`);
  console.log(`  Result (${result.elapsed}s)`);
  console.log(`  ${result.output.slice(0, 300)}${result.output.length > 300 ? "..." : ""}\n`);

  spawnSync("osascript", ["-e", "beep 3"]);
  console.log("  Done.\n");
}

main();
