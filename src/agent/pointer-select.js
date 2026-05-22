#!/usr/bin/env node
import { spawnSync } from "child_process";
import { readFileSync } from "fs";

const MODE = process.argv.includes("--region") ? "region"
  : process.argv.includes("--text") ? "text"
  : process.argv.includes("--clipboard") ? "clipboard"
  : "auto";

function getCursorContext() {
  const script = `
import json, subprocess, Quartz, AppKit
pos = Quartz.CGEventGetLocation(Quartz.CGEventCreate(None))
ws = AppKit.NSWorkspace.sharedWorkspace()
app = ws.activeApplication()
appName = app.get('NSApplicationName', 'unknown')
try:
    clip = subprocess.run(['pbpaste'], capture_output=True, text=True, timeout=3).stdout.strip()
except Exception:
    clip = ''
print(json.dumps({
    'cursorX': pos.x, 'cursorY': pos.y,
    'activeApp': appName,
    'selectedText': clip or ''
}))
`;
  const proc = spawnSync("python3", ["-c", script], {
    encoding: "utf-8", timeout: 5000
  });
  return JSON.parse(proc.stdout.trim());
}

function getClipboard() {
  const proc = spawnSync("pbpaste", [], { encoding: "utf-8", timeout: 3000 });
  return proc.stdout?.trim() || "";
}

function captureRegion() {
  const path = `/tmp/pointer-region-${Date.now()}.png`;
  const proc = spawnSync("screencapture", ["-i", "-x", path], {
    timeout: 60000, stdio: "inherit"
  });
  try {
    const stat = readFileSync(path);
    if (stat.length === 0) return null;
    return path;
  } catch { return null; }
}

function main() {
  const ctx = getCursorContext();
  console.log(`\n  \u26a1 Pointer Select\n  ${"\u2500".repeat(50)}`);
  console.log(`  App:    ${ctx.activeApp}`);
  console.log(`  Mouse:  ${ctx.cursorX}, ${ctx.cursorY}`);

  if (MODE === "region") {
    console.log(`  Mode:   Region capture (drag to select area)\n`);
    console.log(`  ${"\u2500".repeat(50)}`);
    console.log(`  Capturing screen region...\n`);
    const path = captureRegion();
    if (!path) {
      console.log("  Cancelled \u2014 no region selected.\n");
      process.exit(0);
    }
    console.log(`  Region saved: ${path}`);
    console.log(`  Send this image to an agent for vision analysis:\n`);
    console.log(`    opencode pointer "analyze this screenshot"`);
    console.log(`    (the image is at ${path})`);
    console.log();
    return;
  }

  let text = "";
  if (MODE === "clipboard") {
    text = getClipboard();
    console.log(`  Mode:   Clipboard\n`);
  } else if (MODE === "text") {
    text = ctx.selectedText;
    console.log(`  Mode:   Selected text\n`);
  } else {
    text = ctx.selectedText || getClipboard();
    console.log(`  Mode:   Auto (${text ? "text found" : "no text \u2014 use --region to capture area"})\n`);
  }

  if (!text) {
    console.log(`  No text selected or in clipboard. Options:\n`);
    console.log(`    --text       Force text mode (select text first)`);
    console.log(`    --region     Capture a screen area`);
    console.log(`    --clipboard  Use clipboard content`);
    console.log();
    process.exit(0);
  }

  const preview = text.length > 150 ? text.slice(0, 150) + "\u2026" : text;
  console.log(`  Text:   ${preview}`);
  console.log(`  ${"\u2500".repeat(50)}\n`);
  console.log(`  Send this context to an agent:\n`);
  console.log(`    opencode pointer "explain this"`);
  console.log(`    node src/agent/pointer.js "${text.slice(0, 80).replace(/"/g, '\\"')}"`);
  console.log();
}

main();
