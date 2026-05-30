#!/usr/bin/env node
import { execSync } from "child_process";
import { setTimeout as sleep } from "timers/promises";

function killStaleElectron() {
  try {
    const out = execSync(
      `ps aux | grep -i electron | grep -v grep | grep -v "Visual Studio" | grep -v VSCODE | grep -v crashpad`,
      { encoding: "utf8", timeout: 5000 }
    );
    const lines = out.trim().split("\n").filter(Boolean);
    if (lines.length > 0) {
      console.log(`  Found ${lines.length} stale Electron process(es), killing...`);
      execSync("pkill -9 -f 'Electron' 2>/dev/null; pkill -9 -f 'vite' 2>/dev/null", { timeout: 3000 });
    }
  } catch {
    // No stale processes
  }
}

async function run(spec) {
  console.log(`\n${"=".repeat(50)}`);
  console.log(`  Running: ${spec}`);
  console.log(`${"=".repeat(50)}\n`);
  const { beforeAll, afterAll, default: testFn } = await import(`./specs/${spec}.mjs`);
  try {
    await beforeAll();
    await testFn();
    console.log(`\n✓ ${spec} passed`);
  } catch (err) {
    console.error(`\n✗ ${spec} failed:`, err.message);
    process.exit(1);
  } finally {
    await afterAll();
  }
}

const specs = ["window-management.pw", "chat-flow.pw", "chat-advanced.pw", "chat-ux.pw", "suggestions.pw", "provider.pw", "failover-capture.pw"];

(async () => {
  killStaleElectron();
  // Small pause to ensure processes are dead
  await sleep(2000);

  for (const spec of specs) {
    killStaleElectron();
    // Longer pause to ensure Electron process fully dies and
    // any stale file locks on settings/sessions are released
    await sleep(3000);
    await run(spec);
  }
  console.log(`\n${"=".repeat(50)}`);
  console.log("  All e2e tests passed");
  console.log(`${"=".repeat(50)}`);
})().catch((e) => {
  console.error("Fatal:", e.message);
  process.exit(1);
});
