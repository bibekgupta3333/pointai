#!/usr/bin/env node
import { spawnSync } from "child_process";

const CMD = process.argv.slice(2).join(" ") || "explain what I'm looking at";

function getDesktopContext() {
  const script = `
    (() => {
      const sys = Application("System Events");
      const loc = sys.mouseLocation();
      const proc = sys.processes.whose({ frontmost: { "=": true } })[0];
      const appName = proc ? proc.name() : "unknown";
      let selected = "";
      try {
        const app = Application(appName);
        app.includeStandardAdditions = true;
        selected = String(app.selection() || "");
      } catch (e) {}
      return JSON.stringify({ cursorX: loc.x, cursorY: loc.y, activeApp: appName, selectedText: selected });
    })();
  `;
  const proc = spawnSync("osascript", ["-l", "JavaScript", "-"], {
    input: script, encoding: "utf-8", timeout: 5000
  });
  return JSON.parse(proc.stdout.trim());
}

function main() {
  console.log(`\n  Pointer Agent\n  ${"─".repeat(50)}`);
  console.log(`  Query: ${CMD}\n`);

  try {
    const context = getDesktopContext();
    console.log(`  Active App: ${context.activeApp}`);
    console.log(`  Mouse:      ${context.cursorX}, ${context.cursorY}`);
    if (context.selectedText) console.log(`  Selected:   ${context.selectedText.slice(0, 80)}${context.selectedText.length > 80 ? "…" : ""}`);
    console.log(`  ${"─".repeat(50)}\n`);
  } catch (e) {
    console.log(`  (Context capture unavailable: ${e.message})`);
  }

  if (CMD.startsWith("cmd:")) {
    const shellCmd = CMD.slice(4);
    console.log(`  Running: ${shellCmd}\n`);
    try {
      const proc = spawnSync(shellCmd, { encoding: "utf-8", timeout: 15000, shell: true });
      if (proc.stdout) console.log(`  ${proc.stdout.trim()}`);
      if (proc.stderr) console.log(`  Error: ${proc.stderr.trim()}`);
      if (proc.status) console.log(`  Exit code: ${proc.status}`);
    } catch (e) {
      console.log(`  Failed: ${e.message}`);
    }
  } else if (CMD.startsWith("open:")) {
    const url = CMD.slice(5);
    spawnSync("open", [url]);
    console.log(`  Opened: ${url}`);
  } else if (CMD.startsWith("git:")) {
    const gitCmd = CMD.slice(4);
    try {
      const out = spawnSync("git", gitCmd.split(" "), { encoding: "utf-8", timeout: 10000 });
      console.log(`  ${out.stdout?.trim() || ""}`);
      if (out.stderr) console.log(`  ${out.stderr.trim()}`);
    } catch (e) {
      console.log(`  Error: ${e.message}`);
    }
  } else {
    console.log(`  Point your cursor at something, then ask:\n`);
    console.log(`    node agent/pointer.js "explain this error"`);
    console.log(`    node agent/pointer.js "cmd: kubectl get pods"`);
    console.log(`    node agent/pointer.js "open: https://aws.amazon.com"`);
    console.log(`    node agent/pointer.js "git: status"`);
    console.log(`    ${"─".repeat(42)}`);
    console.log(`  Or run 'opencode pointer' for the full agent.`);
  }
  console.log();
}

main();
