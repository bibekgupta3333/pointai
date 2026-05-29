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
  const pointerDir = path.join(os.homedir(), ".pointer");
  for (const dir of [path.join(pointerDir, "sessions"), path.join(pointerDir, "drawer")]) {
    if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(pointerDir, "settings.json"), JSON.stringify({ provider: "opencode" }));
  const sdir = path.join(pointerDir, "sessions");
  fs.mkdirSync(sdir, { recursive: true });
  const sid = "ses_sug_" + Date.now();
  fs.writeFileSync(path.join(sdir, sid + ".json"), JSON.stringify({ id: sid, provider: "opencode", context: { mode: "text", activeApp: "Finder", cursorX: 0, cursorY: 0, selectedText: "", regionPath: null, source: "clipboard", capturedAt: Math.floor(Date.now() / 1000) }, messages: [], status: "idle", createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000) }));
  fs.writeFileSync(path.join(sdir, "index.json"), JSON.stringify([{ id: sid, path: path.join(sdir, sid + ".json"), createdAt: Math.floor(Date.now() / 1000) }]));

  app = await electron.launch({ args: [path.join(rootDir, "apps/desktop/dist/main.js")], cwd: rootDir, env: { ...process.env, NODE_ENV: "production" } });
  await wait(6000);
  win = app.windows().find((w) => w.url().startsWith("file://"));
  if (!win) throw new Error("No window");
}

export async function beforeAll() { process.env.NODE_ENV = "production"; }
export async function afterAll() { if (app) await app.close(); }

export default async function run() {
  await launch();

  async function triggerClipboard(text) {
    await app.evaluate(({ clipboard }, t) => { clipboard.writeText(t); }, text);
    await wait(300);
    return await win.evaluate(async () => {
      return await window.electronAPI.triggerSelectionViaClipboard();
    });
  }

  // Trigger suggestion via clipboard and dispatch the overlay event
  async function showOverlay(text) {
    const result = await triggerClipboard(text);
    if (result && result.suggestions && result.suggestions.length > 0) {
      await win.evaluate((data) => {
        window.dispatchEvent(new CustomEvent("pointer:show-suggestions", {
          detail: {
            suggestions: data.suggestions,
            selectedText: data.selected_text || data.selectedText || "",
          },
        }));
      }, result);
    }
    return result;
  }

  // ── 1. Error text ──
  console.log("--- Error text suggestions ---");
  await showOverlay("Error: something broke at line 42 in app.js");

  let chips = [];
  for (let i = 0; i < 20; i++) {
    await wait(500);
    chips = await $(".suggestion-chip .suggestion-chip__label").allTextContents().catch(() => []);
    if (chips.length > 0) break;
  }
  assert(chips.length >= 2, `Error text should show at least 2 chips, got ${chips.length}: ${JSON.stringify(chips)}`);
  assert(chips[0] === "Fix this error", `First chip should be "Fix this error", got "${chips[0]}"`);
  console.log("✓ 1. Error text shows correct suggestion chips");

  // Close overlay
  await win.keyboard.press("Escape");
  await wait(500);

  // ── 2. Fallback ──
  console.log("--- Fallback suggestions ---");
  await showOverlay("The weather today is nice and sunny.");

  for (let i = 0; i < 20; i++) {
    await wait(500);
    chips = await $(".suggestion-chip .suggestion-chip__label").allTextContents().catch(() => []);
    if (chips.length > 0) break;
  }
  const expectedFallbacks = ["Summarize", "Explain", "Translate", "Improve writing"];
  const hasFallback = expectedFallbacks.some(f => chips.includes(f));
  assert(hasFallback, `Expected fallback suggestions, got ${JSON.stringify(chips)}`);
  console.log("✓ 2. Plain text shows fallback suggestion chips");

  await win.keyboard.press("Escape");
  await wait(500);

  // ── 3. URL ──
  console.log("--- URL suggestions ---");
  await showOverlay("Check out https://example.com for more info");

  for (let i = 0; i < 20; i++) {
    await wait(500);
    chips = await $(".suggestion-chip .suggestion-chip__label").allTextContents().catch(() => []);
    if (chips.length > 0) break;
  }
  assert(chips.some(c => c.includes("Open in browser")), `Expected "Open in browser", got ${JSON.stringify(chips)}`);
  assert(chips.some(c => c.includes("Summarize link")), `Expected "Summarize link", got ${JSON.stringify(chips)}`);
  console.log("✓ 3. URL text shows correct suggestion chips");

  await win.keyboard.press("Escape");
  await wait(500);

  // ── 4. Code ──
  console.log("--- Code suggestions ---");
  await showOverlay("function add(a, b) { return a + b; }");

  for (let i = 0; i < 20; i++) {
    await wait(500);
    chips = await $(".suggestion-chip .suggestion-chip__label").allTextContents().catch(() => []);
    if (chips.length > 0) break;
  }
  assert(chips.some(c => c.includes("Refactor")), `Expected "Refactor this code", got ${JSON.stringify(chips)}`);
  assert(chips.some(c => c.includes("Explain this code")), `Expected "Explain this code", got ${JSON.stringify(chips)}`);
  console.log("✓ 4. Code text shows correct suggestion chips");

  await win.keyboard.press("Escape");
  await wait(500);

  // ── 5. Overlay UI: backdrop, popup, input ──
  await showOverlay("Test text for overlay UI");

  const overlay = $(".suggestion-overlay");
  await overlay.waitFor({ state: "visible", timeout: 5000 });
  assert(await overlay.isVisible(), "Suggestion overlay should be visible");

  const popup = $(".suggestion-overlay__popup");
  assert(await popup.isVisible(), "Popup should be visible inside overlay");

  const inputBox = $(".selection-popup__input");
  await inputBox.waitFor({ state: "visible", timeout: 3000 });
  const placeholder = await inputBox.getAttribute("placeholder");
  assert(placeholder && placeholder.length > 0, "Custom prompt input should have a placeholder");
  console.log("✓ 5. Suggestion overlay with backdrop, popup, and input box");

  // ── 6. Overlay closes on Escape ──
  await win.keyboard.press("Escape");
  await wait(500);
  const overlayGone = await $(".suggestion-overlay").isVisible().catch(() => false);
  assert(!overlayGone, "Overlay should close on Escape");
  console.log("✓ 6. Overlay closes on Escape");

  await app.close();
  console.log("\n✓ All suggestion overlay tests passed");
}
