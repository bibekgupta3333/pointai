import { _electron as electron } from "playwright";
import path from "path";
import fs from "fs";
import os from "os";
import { fileURLToPath } from "url";
import { assert } from "../helper.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

let app, win;
function $(sel) { return win.locator(sel); }

async function launch() {
  const sdir = path.join(os.homedir(), ".pointer", "sessions");
  const drawer = path.join(os.homedir(), ".pointer", "drawer");
  for (const d of [sdir, drawer]) if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { recursive: true, force: true });

  fs.writeFileSync(path.join(os.homedir(), ".pointer", "settings.json"), JSON.stringify({ provider: "opencode" }));
  const sid = "ses_ux_" + Date.now();
  fs.mkdirSync(sdir, { recursive: true });
  fs.writeFileSync(path.join(sdir, sid + ".json"), JSON.stringify({ id: sid, provider: "opencode", context: { mode: "text", activeApp: "Finder", cursorX: 0, cursorY: 0, selectedText: "", regionPath: null, source: "clipboard", capturedAt: Math.floor(Date.now() / 1000) }, messages: [{ role: "user", content: "hello", timestamp: Date.now() }], status: "idle", createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000) }));
  fs.writeFileSync(path.join(sdir, "index.json"), JSON.stringify([{ id: sid, path: path.join(sdir, sid + ".json"), createdAt: Math.floor(Date.now() / 1000) }]));

  app = await electron.launch({ args: [path.join(rootDir, "apps/desktop/dist/main.js")], cwd: rootDir, env: { ...process.env, NODE_ENV: "production" } });
  await wait(6000);
  win = app.windows().find((w) => w.url().startsWith("file://"));
  if (!win) throw new Error("No window");
  await $(".chat-composer__input").waitFor({ state: "visible", timeout: 8000 });
}

export async function beforeAll() { process.env.NODE_ENV = "production"; }
export async function afterAll() { if (app) await app.close(); }

export default async function run() {
  await launch();

  // ── 1. Auto-resize textarea ──
  const ta = $(".chat-composer__input");
  const h0 = await ta.evaluate((el) => el.scrollHeight);
  await ta.fill("A".repeat(200));
  await wait(300);
  const h1 = await ta.evaluate((el) => el.scrollHeight);
  assert(h1 > h0, `Textarea should grow with content (${h0} → ${h1})`);
  await ta.fill("");
  await wait(300);
  const h2 = await ta.evaluate((el) => el.scrollHeight);
  assert(h2 <= Math.max(h0, 36), `Textarea should shrink back`);
  console.log("✓ 1. Textarea auto-resizes with content");

  // ── 2. Cmd+Enter (Meta on macOS) sends ──
  await ta.fill("cmd+enter test");
  await wait(100);
  const countBefore = await $(".chat-msg--user").count();
  await ta.focus();
  await win.keyboard.press("Meta+Enter");
  await wait(1000);
  const countAfter = await $(".chat-msg--user").count();
  assert(countAfter > countBefore, `Cmd+Enter should send (${countBefore} → ${countAfter})`);
  console.log("✓ 2. Cmd+Enter sends message");

  // Clean the second message so we only have 1 user message for subsequent tests
  // by reloading the app with a fresh session that has only 1 message
  await app.close();
  const sdir = path.join(os.homedir(), ".pointer", "sessions");
  const sid2 = "ses_ux2_" + Date.now();
  fs.writeFileSync(path.join(sdir, sid2 + ".json"), JSON.stringify({ id: sid2, provider: "opencode", context: { mode: "text", activeApp: "Finder", cursorX: 0, cursorY: 0, selectedText: "", regionPath: null, source: "clipboard", capturedAt: Math.floor(Date.now() / 1000) }, messages: [{ role: "user", content: "hello", timestamp: Date.now() }], status: "idle", createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000) }));
  fs.writeFileSync(path.join(sdir, "index.json"), JSON.stringify([{ id: sid2, path: path.join(sdir, sid2 + ".json"), createdAt: Math.floor(Date.now() / 1000) }]));
  app = await electron.launch({ args: [path.join(rootDir, "apps/desktop/dist/main.js")], cwd: rootDir, env: { ...process.env, NODE_ENV: "production" } });
  await wait(6000);
  win = app.windows().find((w) => w.url().startsWith("file://"));
  if (!win) throw new Error("No window");
  const ta2 = $(".chat-composer__input");
  await ta2.waitFor({ state: "visible", timeout: 8000 });

  // ── 3. Send to get assistant response for copy/timestamp/retry tests ──
  await ta2.fill("hello again");
  await wait(100);
  await win.keyboard.press("Enter");

  // Wait for assistant response
  for (let i = 0; i < 30; i++) {
    await wait(1000);
    const lbl = await $(".chat-status__label").textContent().catch(() => "");
    if (lbl.toLowerCase().includes("completed")) break;
  }

  // ── 4. Copy button on assistant message ──
  const assistantMsg = $(".chat-msg--assistant");
  await assistantMsg.waitFor({ state: "visible", timeout: 15000 });
  await assistantMsg.hover();
  await wait(300);

  const copyBtn = $(".chat-msg--assistant .chat-msg__copy");
  await copyBtn.waitFor({ state: "visible", timeout: 3000 });
  assert(await copyBtn.isVisible(), "Copy button visible on message hover");

  await copyBtn.click();
  await wait(500);
  const copyDone = await $(".chat-msg__copy--done").isVisible().catch(() => false);
  assert(copyDone, "Copy button shows checkmark after click");
  console.log("✓ 3. Copy button copies assistant response");

  // ── 5. Timestamps visible ──
  const timeText = await $(".chat-msg__time").first().textContent();
  assert(timeText && timeText.length > 0, `Timestamp should have text, got "${timeText}"`);
  const isRelative = timeText.includes("m ago") || timeText.includes("s ago") || timeText.includes("h ago") || timeText === "just now";
  assert(isRelative, `Timestamp should be relative, got "${timeText}"`);
  console.log("✓ 4. Messages show relative timestamps");

  // ── 6. Retry button on last user message ──
  const lastUserMsg = $(".chat-msg--user").last();
  await lastUserMsg.hover();
  await wait(300);

  const retryBtn = $(".chat-msg--user .chat-msg__retry");
  await retryBtn.waitFor({ state: "visible", timeout: 3000 });
  assert(await retryBtn.isVisible(), "Retry button visible on last user message");

  const msgsBefore = await $(".chat-msg").count();
  await retryBtn.click();
  await wait(3000);
  const msgsAfter = await $(".chat-msg").count();
  assert(msgsAfter > msgsBefore, `Retry should add messages (${msgsBefore} → ${msgsAfter})`);
  console.log("✓ 5. Retry button re-sends last user message");

  await app.close();
  console.log("\n✓ All chat UX tests passed");
}
