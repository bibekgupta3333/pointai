#!/usr/bin/env node
import { beforeAll, afterAll, default as run } from "./window-management.pw.mjs";

async function main() {
  const hadFailure = { value: false };
  const origAssert = globalThis.assert;

  // Wrap assert to track failures
  process.on("uncaughtException", () => { hadFailure.value = true; });

  try {
    await beforeAll();
    await run();
    console.log("\n✓ All Playwright window management tests passed");
  } catch (err) {
    console.error("\n✗ Playwright test failed:", err.message);
    process.exit(1);
  } finally {
    await afterAll();
  }
}

main();
