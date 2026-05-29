#!/usr/bin/env node
import { beforeAll, afterAll, default as run } from "./chat-flow.pw.mjs";

async function main() {
  try {
    await beforeAll();
    await run();
    console.log("\n✓ All Playwright chat flow tests passed");
  } catch (err) {
    console.error("\n✗ Playwright test failed:", err.message);
    process.exit(1);
  } finally {
    await afterAll();
  }
}

main();
