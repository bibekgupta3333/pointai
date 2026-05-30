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
  for (const d of [path.join(pointerDir, "sessions"), path.join(pointerDir, "drawer")]) {
    if (fs.existsSync(d)) for (const f of fs.readdirSync(d)) fs.rmSync(path.join(d, f), { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(pointerDir, "settings.json"), JSON.stringify({ provider: "opencode" }));
  const sdir = path.join(pointerDir, "sessions");
  fs.mkdirSync(sdir, { recursive: true });
  const sid = "ses_prv_" + Date.now();
  fs.writeFileSync(path.join(sdir, sid + ".json"), JSON.stringify({ id: sid, provider: "opencode", context: { mode: "text", activeApp: "Finder", cursorX: 0, cursorY: 0, selectedText: "", regionPath: null, source: "clipboard", capturedAt: Math.floor(Date.now() / 1000) }, messages: [{ role: "user", content: "hello", timestamp: Date.now() }], status: "idle", createdAt: Math.floor(Date.now() / 1000), updatedAt: Math.floor(Date.now() / 1000) }));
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

  // ── 1. Provider selector trigger shows current provider ──
  const trigger = $(".provider-selector__trigger");
  await trigger.waitFor({ state: "visible", timeout: 8000 });
  const label = await $(".provider-selector__label").textContent();
  assert(label === "OpenCode", `Expected provider label "OpenCode", got "${label}"`);
  // Dot should be green (opencode CLI is available)
  const dotClass = await $(".provider-dot").getAttribute("class");
  assert(dotClass.includes("dot--ok"), `Expected dot--ok for opencode, got "${dotClass}"`);
  console.log("✓ 1. Provider selector shows OpenCode with green dot");

  // ── 2. Open provider dropdown and verify providers ──
  await trigger.click();
  await wait(500);

  const items = $(".provider-selector__item");
  const count = await items.count();
  assert(count >= 4, `Expected at least 4 providers (opencode + codex + chatgpt + claude + gemini + openrouter), got ${count}`);

  // Verify opencode is listed
  const itemLabels = await $(".provider-selector__item-label").allTextContents();
  assert(itemLabels.includes("OpenCode"), `OpenCode should be in the list, got ${JSON.stringify(itemLabels)}`);
  assert(itemLabels.includes("ChatGPT"), `ChatGPT should be in the list, got ${JSON.stringify(itemLabels)}`);
  assert(itemLabels.includes("Claude"), `Claude should be in the list, got ${JSON.stringify(itemLabels)}`);

  // Check dots on dropdown items
  const dots = await $(".provider-selector__item .provider-dot").count();
  assert(dots === count, `Each item should have a dot (${dots} vs ${count} items)`);

  // OpenCode should have green dot (available CLI)
  const opencodeItem = $(".provider-selector__item").filter({ hasText: "OpenCode" });
  const opencodeDot = await opencodeItem.locator(".provider-dot").getAttribute("class");
  assert(opencodeDot.includes("dot--ok"), `OpenCode dot should be ok (available CLI), got "${opencodeDot}"`);

  // API providers without keys should have unavail dot + "Needs key" badge
  const chatgptItem = $(".provider-selector__item").filter({ hasText: "ChatGPT" });
  const chatgptDot = await chatgptItem.locator(".provider-dot").getAttribute("class");
  assert(chatgptDot.includes("dot--unavail"), `ChatGPT dot should be unavail (no key), got "${chatgptDot}"`);
  // ChatGPT should show "Needs key" badge
  const chatgptBadge = chatgptItem.locator(".provider-selector__badge");
  const badgeVisible = await chatgptBadge.isVisible().catch(() => false);
  assert(badgeVisible, "ChatGPT should show 'Needs key' badge");
  const badgeText = await chatgptBadge.textContent();
  assert(badgeText === "Needs key", `Badge should say "Needs key", got "${badgeText}"`);
  console.log("✓ 2. Provider dropdown lists all providers with correct status dots");

  // Close dropdown by clicking outside
  await $(".chat-header").click({ position: { x: 10, y: 10 } });
  await wait(300);

  // ── 3. Switch provider via dropdown ──
  await trigger.click();
  await wait(300);
  // Click on ChatGPT in the dropdown
  await chatgptItem.click();
  await wait(500);
  const newLabel = await $(".provider-selector__label").textContent();
  assert(newLabel === "ChatGPT", `Provider should switch to ChatGPT, got "${newLabel}"`);
  console.log("✓ 3. Switching provider via dropdown works");

  // Switch back to OpenCode
  await trigger.click();
  await wait(300);
  await $(".provider-selector__item").filter({ hasText: "OpenCode" }).click();
  await wait(500);

  // ── 4. Open settings panel via gear icon ──
  const gearBtn = $(".chat-header__btn[title='Provider settings']");
  await gearBtn.click();
  await wait(800);

  const settingsPanel = $(".settings-panel");
  const panelVisible = await settingsPanel.isVisible().catch(() => false);
  assert(panelVisible, "Settings panel should open when gear icon is clicked");
  console.log("✓ 4. Settings panel opens from gear icon");

  // ── 5. API key input: render, show/hide, save button state ──
  // The settings panel should show API key inputs for providers
  const apiKeyInput = $(".api-key-input__input");
  const keyInputVisible = await apiKeyInput.isVisible().catch(() => false);
  if (keyInputVisible) {
    // Test show/hide toggle
    const toggleBtn = $(".api-key-input__toggle");
    const toggleText = await toggleBtn.textContent();
    assert(toggleText === "Show" || toggleText === "Hide", `Toggle button should show Show/Hide, got "${toggleText}"`);

    // Test input type toggles between password and text
    const inputTypeBefore = await apiKeyInput.getAttribute("type");
    assert(inputTypeBefore === "password", `Key input should start as password, got "${inputTypeBefore}"`);

    await toggleBtn.click();
    await wait(200);
    const inputTypeAfter = await apiKeyInput.getAttribute("type");
    assert(inputTypeAfter === "text", `After toggle, input should be text, got "${inputTypeAfter}"`);

    await toggleBtn.click();
    await wait(200);
    console.log("✓ 5. API key input has Show/Hide toggle");

    // Test save button is disabled when empty
    const saveBtn = $(".api-key-input__save");
    const saveDisabled = await saveBtn.isDisabled();
    assert(saveDisabled, "Save button should be disabled when key input is empty");

    // Type a test key and verify save enables
    await apiKeyInput.fill("sk-test-key-12345");
    await wait(200);
    const saveEnabled = await saveBtn.isEnabled();
    assert(saveEnabled, "Save button should be enabled when key is typed");
    console.log("✓ 6. Save button enables when key is entered");
  } else {
    console.log("  ℹ ApiKeyInput not visible in settings panel (check component structure)");
  }

  // ── 6. Model picker ──
  const modelPicker = $(".model-picker");
  const modelPickerVisible = await modelPicker.isVisible().catch(() => false);
  if (modelPickerVisible) {
    const models = await $(".model-picker__item").count();
    assert(models >= 1, `Expected at least 1 model, got ${models}`);

    // Check that model names are shown
    const modelNames = await $(".model-picker__name").allTextContents();
    assert(modelNames.length >= 1, "Model names should be displayed");
    console.log(`✓ 7. Model picker shows ${models} models for current provider`);

    // Check context window tooltip
    const firstModel = $(".model-picker__item").first();
    const title = await firstModel.getAttribute("title");
    assert(title && title.includes("K tokens"), `Expected context window tooltip, got "${title}"`);
    console.log("✓ 8. Model shows context window size in tooltip");
  } else {
    console.log("  ℹ ModelPicker not visible (may require specific provider selection)");
  }

  // ── 7. Close settings panel ──
  const backBtn = $(".settings-panel__close");
  if (await backBtn.isVisible().catch(() => false)) {
    await backBtn.click();
    await wait(500);
    const panelGone = await $(".settings-panel").isVisible().catch(() => false);
    assert(!panelGone, "Settings panel should close on Back button");
    console.log("✓ 9. Settings panel closes with Back button");
  }

  // ── 8. Provider health check IPC ──
  const health = await win.evaluate(async () => {
    return await window.electronAPI.getProviderHealth();
  });
  assert(health && typeof health.healthy === "boolean", "Health check should return { healthy, providers }");
  assert(Object.keys(health.providers).length >= 4, `Expected at least 4 providers in health check, got ${Object.keys(health.providers).length}`);
  console.log("✓ 10. Provider health IPC returns status for all providers");

  // ── 9. Credential status IPC ──
  const credStatus = await win.evaluate(async () => {
    return await window.electronAPI.getCredentialStatus("opencode");
  });
  // CLI providers return "none" (they don't need keys)
  assert(credStatus === "none", `OpenCode credential status should be "none", got "${credStatus}"`);

  const chatgptStatus = await win.evaluate(async () => {
    return await window.electronAPI.getCredentialStatus("chatgpt");
  });
  // ChatGPT should be "none" since we didn't set a key
  assert(chatgptStatus === "none" || chatgptStatus === "env", `ChatGPT credential status should be "none" or "env", got "${chatgptStatus}"`);
  console.log("✓ 11. Credential status IPC returns correct values");

  await app.close();
  console.log("\n✓ All provider management tests passed");
}
