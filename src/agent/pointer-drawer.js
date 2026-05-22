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
  const selectedText = clipProc.stdout?.trim() || "";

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

function opencodeQuery(query) {
  console.log(`  Sending to ${AGENT}...`);
  const start = Date.now();
  const proc = spawnSync("opencode", ["run", query], {
    encoding: "utf-8", timeout: 120000, maxBuffer: 10 * 1024 * 1024
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  return { output: proc.stdout?.trim() || proc.stderr?.trim() || "(no output)", elapsed };
}

function codexQuery(query) {
  console.log(`  Sending to ${AGENT}...`);
  const start = Date.now();
  const proc = spawnSync("codex", ["-p", query], {
    encoding: "utf-8", timeout: 120000, maxBuffer: 10 * 1024 * 1024
  });
  const elapsed = ((Date.now() - start) / 1000).toFixed(1);
  return { output: proc.stdout?.trim() || proc.stderr?.trim() || "(no output)", elapsed };
}

function buildProcessingHTML() {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pointer Drawer</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #1a1a2e;
    color: #e0e0e0;
    width: 420px;
    padding: 16px;
    font-size: 13px;
    line-height: 1.5;
    border: 2px solid #ff9800;
    animation: pulseBorder 1.5s ease-in-out infinite;
  }
  @keyframes pulseBorder {
    0%, 100% { border-color: #ff9800; }
    50% { border-color: #ff5722; }
  }
  .center { text-align: center; margin-top: 48px; }
  .spinner {
    width: 28px; height: 28px; border: 3px solid #2a2a4a;
    border-top-color: #7c7cff; border-radius: 50%;
    animation: spin 0.8s linear infinite; margin: 0 auto 12px;
  }
  @keyframes spin { to { transform: rotate(360deg); } }
  .label { color: #888; font-size: 12px; }
</style>
</head>
<body>
  <div class="center">
    <div class="spinner"></div>
    <div class="label">Processing via ${AGENT}...</div>
  </div>
</body>
</html>`;
}

function buildResultHTML(context, regionPath, result) {
  const text = context.selectedText || "(no text selected)";
  const preview = text.length > 500 ? text.slice(0, 500) + "…" : text;
  const resultText = result.output || "(no result)";
  const escapedResult = resultText
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\n/g, "<br>");
  const stats = buffer.getStats();

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pointer Drawer</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    background: #1a1a2e;
    color: #e0e0e0;
    width: 420px;
    padding: 16px;
    font-size: 13px;
    line-height: 1.5;
    border: 2px solid #4caf50;
    animation: doneFlash 0.6s ease-out 3;
  }
  @keyframes doneFlash {
    0% { border-color: #81c784; }
    50% { border-color: #4caf50; }
    100% { border-color: #81c784; }
  }
  .header {
    display: flex; align-items: center; gap: 8px;
    margin-bottom: 12px; padding-bottom: 8px;
    border-bottom: 1px solid #2a2a4a;
  }
  .header h1 { font-size: 14px; font-weight: 600; color: #7c7cff; }
  .header .agent { font-size: 11px; color: #888; margin-left: auto; }
  .header .buf { font-size: 10px; color: #555; }
  .buf-bar {
    width: 60px; height: 4px; background: #2a2a4a; border-radius: 2px;
    display: inline-block; vertical-align: middle; margin-left: 4px;
  }
  .buf-fill { height: 100%; border-radius: 2px; background: #4caf50; }
  .buf-fill.warn { background: #ff9800; }
  .buf-fill.full { background: #f44336; }
  .context-box {
    background: #16213e; border-radius: 6px; padding: 8px 10px;
    margin-bottom: 12px; font-size: 12px;
  }
  .context-box .label { color: #888; font-size: 10px; text-transform: uppercase; }
  .context-box .app { color: #7c7cff; }
  .context-box .pos { color: #888; margin-left: 8px; }
  .context-box .text { color: #ccc; margin-top: 4px; font-family: 'SF Mono', monospace; font-size: 11px; }
  .result {
    background: #0f3460; border-radius: 6px; padding: 10px;
    font-family: 'SF Mono', monospace; font-size: 11px;
    line-height: 1.6; max-height: 500px; overflow-y: auto;
    white-space: pre-wrap; word-break: break-word;
  }
  .region-preview { margin-top: 8px; }
  .region-preview img { width: 100%; border-radius: 4px; }
  .footer {
    margin-top: 10px; font-size: 10px; color: #555; text-align: center;
  }
  .status { color: #4caf50; margin-top: 8px; font-size: 11px; }
  .error { color: #f44336; }
  ::-webkit-scrollbar { width: 4px; }
  ::-webkit-scrollbar-track { background: #1a1a2e; }
  ::-webkit-scrollbar-thumb { background: #3a3a5a; border-radius: 2px; }
</style>
</head>
<body>
  <div class="header">
    <h1>Pointer</h1>
    <span class="agent">via ${AGENT} (${result.elapsed}s)</span>
    <span class="buf">${stats.humanTotal}/${stats.humanMax} <span class="buf-bar"><span class="buf-fill${parseFloat(stats.usagePercent) > 80 ? ' full' : parseFloat(stats.usagePercent) > 50 ? ' warn' : ''}" style="width:${Math.min(100, parseFloat(stats.usagePercent))}%"></span></span></span>
  </div>
  <div class="context-box">
    <div>
      <span class="label">App</span>
      <span class="app">${context.activeApp}</span>
      <span class="pos">(${context.cursorX}, ${context.cursorY})</span>
    </div>
    <div class="text">${preview}</div>
  </div>
  ${regionPath ? `<div class="region-preview"><img src="file://${regionPath}" alt="region"></div>` : ""}
  <div class="result">${escapedResult}</div>
  <div class="footer">${stats.humanTotal}/${stats.humanMax} &bull; Cmd+W to close</div>
</body>
</html>`;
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

function updateDrawer(html) {
  writeFileSync(HTML_FILE, html, "utf-8");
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
      context.selectedText = proc.stdout?.trim() || "";
    }
    console.log(`  Mode:  Text (from ${src})\n`);
  }

  const query = context.selectedText
    ? `explain this: ${context.selectedText.slice(0, 500)}`
    : "describe what you see in this screenshot";

  showProcessing(context.cursorX, context.cursorY);

  let result;
  if (AGENT === "codex") result = codexQuery(query);
  else result = opencodeQuery(query);

  const payload = { timestamp: new Date().toISOString(), context, regionPath, result };
  writeFileSync(RESULT_FILE, JSON.stringify(payload, null, 2), "utf-8");
  buffer.write(`conversation-${Date.now()}.json`, JSON.stringify(payload), { type: "conversation", app: context.activeApp });

  console.log(`  ${"─".repeat(50)}`);
  console.log(`  Result (${result.elapsed}s)`);
  console.log(`  ${result.output.slice(0, 300)}${result.output.length > 300 ? "..." : ""}\n`);

  const html = buildResultHTML(context, regionPath, result);
  updateDrawer(html);
  spawnSync("osascript", ["-e", "beep 3"]);
  console.log("  Done.\n");
}

main();
