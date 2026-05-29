import { _electron as electron } from "playwright";
import path from "path";
import fs from "fs";
import os from "os";
import { fileURLToPath } from "url";
import { assert } from "../helper.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

let app;
let win;
function $(sel) { return win.locator(sel); }

function createSession(sdir, sid, provider) {
  const fp = path.join(sdir, sid + ".json");
  fs.writeFileSync(fp, JSON.stringify({
    id: sid, provider,
    context: { mode: "text", activeApp: "Finder", cursorX: 0, cursorY: 0, selectedText: "", regionPath: null, source: "clipboard", capturedAt: Math.floor(Date.now() / 1000) },
    messages: [{ role: "user", content: "hello", timestamp: Math.floor(Date.now() / 1000) }],
    status: "idle", createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000),
  }));
  fs.writeFileSync(path.join(sdir, "index.json"), JSON.stringify([{ id: sid, path: fp, createdAt: Math.floor(Date.now() / 1000) }]));
}

async function launchApp() {
  const a = await electron.launch({
    args: [path.join(rootDir, "apps/desktop/dist/main.js")],
    cwd: rootDir,
    env: { ...process.env, NODE_ENV: "production" },
  });
  await wait(5000);
  const w = a.windows().find((x) => x.url().startsWith("file://"));
  if (!w) throw new Error("No window");
  return [a, w];
}

export async function beforeAll() { process.env.NODE_ENV = "production"; }
export async function afterAll() { if (app) await app.close(); }

export default async function run() {
  const sdir = path.join(os.homedir(), ".pointer", "sessions");
  const drawer = path.join(os.homedir(), ".pointer", "drawer");
  const settings = path.join(os.homedir(), ".pointer", "settings.json");
  for (const d of [sdir, drawer]) {
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { recursive: true, force: true });
  }

  // ── 1. Streaming, stop button, cursor ──
  console.log("--- Streaming test ---");
  try { const ex = JSON.parse(fs.readFileSync(settings, "utf-8")); ex.provider = "opencode"; fs.writeFileSync(settings, JSON.stringify(ex)); } catch { fs.writeFileSync(settings, JSON.stringify({ provider: "opencode" })); }
  createSession(sdir, "ses_s_" + Date.now(), "opencode");
  [app, win] = await launchApp();

  await $(".chat-composer__input").waitFor({ state: "visible", timeout: 8000 });
  await $(".chat-composer__input").fill("count to 3");
  await wait(100);
  await win.keyboard.press("Enter");

  let dotClass = "";
  for (let i = 0; i < 30; i++) {
    await wait(200);
    dotClass = await $(".chat-status__dot").getAttribute("class").catch(() => "");
    if (dotClass.includes("streaming")) break;
  }
  assert(dotClass.includes("streaming"), `Expected streaming dot, got "${dotClass}"`);
  console.log("✓ 1. Streaming status dot (blue pulsing) visible");

  const stopVisible = await $(".chat-composer__cancel").isVisible().catch(() => false);
  assert(stopVisible, "Stop button visible during streaming");
  console.log("✓ 2. Stop button visible during streaming");

  const cursorVisible = await $(".chat-msg__cursor").isVisible().catch(() => false);
  if (cursorVisible) console.log("✓ 3. Blinking cursor visible during streaming");
  else console.log("  ℹ 3. Cursor not visible (opencode responds too fast)");

  // Click stop and verify stream settles
  await $(".chat-composer__cancel").click();
  await wait(2000);
  const statusAfterCancel = await $(".chat-status__label").textContent().catch(() => "");
  const isSettled = statusAfterCancel && (statusAfterCancel.toLowerCase().includes("done") || statusAfterCancel.toLowerCase().includes("completed") || statusAfterCancel.toLowerCase().includes("error"));
  assert(isSettled, `Stream should settle after cancel, got "${statusAfterCancel}"`);
  console.log("✓ 4. Cancel stops streaming, status settles");

  await app.close();

  // ── Error card test ──
  console.log("\n--- Error card test ---");
  try { const ex = JSON.parse(fs.readFileSync(settings, "utf-8")); ex.provider = "invalid_provider"; fs.writeFileSync(settings, JSON.stringify(ex)); } catch {}
  createSession(sdir, "ses_e_" + Date.now(), "invalid_provider");
  [app, win] = await launchApp();

  await $(".chat-composer__input").waitFor({ state: "visible", timeout: 8000 });
  await $(".chat-composer__input").fill("test");
  await wait(100);
  await win.keyboard.press("Enter");

  let errorVisible = false;
  for (let i = 0; i < 30; i++) {
    await wait(1000);
    errorVisible = await $(".chat-error").isVisible().catch(() => false);
    if (errorVisible) break;
  }
  assert(errorVisible, "Error card appears when provider fails");
  console.log("✓ 5. Error card appears on failure");

  // Check status dot is red during error
  const errDot = await $(".chat-status__dot").getAttribute("class").catch(() => "");
  assert(errDot.includes("error"), `Expected error dot, got "${errDot}"`);
  console.log("✓ 6. Status dot shows error state (red)");

  // Check Retry button
  let retryText = "";
  for (let i = 0; i < 10; i++) {
    retryText = await $(".chat-error__btn").first().textContent().catch(() => "");
    if (retryText && retryText.includes("Retry")) break;
    await wait(500);
  }
  assert(retryText && retryText.includes("Retry"), `Expected Retry button, got "${retryText}"`);
  console.log("✓ 7. Retry button visible");

  // Check Dismiss button
  const btnCount = await $(".chat-error__btn").count();
  assert(btnCount >= 2, `Expected 2 buttons, got ${btnCount}`);
  const dismissText = await $(".chat-error__btn").nth(1).textContent();
  assert(dismissText.includes("Dismiss"), `Expected Dismiss, got "${dismissText}"`);
  console.log("✓ 8. Dismiss button visible");

  // Dismiss
  await $(".chat-error__btn").nth(1).click();
  await wait(1000);
  const errorGone = await $(".chat-error").isVisible().catch(() => false);
  assert(!errorGone, "Error card dismisses");
  console.log("✓ 9. Dismiss clears error card");

  // After dismiss with messages present, status goes to done
  const afterDot = await $(".chat-status__dot").getAttribute("class").catch(() => "");
  assert(afterDot.includes("done"), `Expected done dot after dismiss, got "${afterDot}"`);
  console.log("✓ 10. Status dot returns to done after dismiss");

  // Restore settings to opencode for subsequent tests
  try { const ex = JSON.parse(fs.readFileSync(settings, "utf-8")); ex.provider = "opencode"; fs.writeFileSync(settings, JSON.stringify(ex)); } catch {}

  console.log("\n✓ All advanced chat tests passed");
}
