import { _electron as electron } from "playwright";
import path from "path";
import fs from "fs";
import os from "os";
import { fileURLToPath } from "url";
import { assert } from "../helper.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/** @type {import('playwright').ElectronApplication} */
let app;
/** @type {import('playwright').Page} */
let win;

const pointerDir = path.join(os.homedir(), ".pointer");
const sessionsDir = path.join(pointerDir, "sessions");
const drawerDir = path.join(pointerDir, "drawer");
const indexPath = path.join(sessionsDir, "index.json");
const settingsPath = path.join(pointerDir, "settings.json");

function cleanPointerState() {
  // Remove stale sessions, agent results, and captures to get a clean state
  for (const dir of [sessionsDir, drawerDir, path.join(pointerDir, "captures")]) {
    if (fs.existsSync(dir)) {
      for (const f of fs.readdirSync(dir)) {
        fs.rmSync(path.join(dir, f), { recursive: true, force: true });
      }
    }
  }
}

function createTestSession() {
  const id = `ses_test_${Date.now()}`;
  const sessionPath = path.join(sessionsDir, `${id}.json`);
  const ts = Math.floor(Date.now() / 1000);
  const session = {
    id,
    provider: "opencode",
    context: {
      mode: "text",
      activeApp: "Finder",
      cursorX: 0,
      cursorY: 0,
      selectedText: "",
      regionPath: null,
      source: "clipboard",
      capturedAt: ts,
    },
    messages: [],
    status: "idle",
    createdAt: ts,
    updatedAt: ts,
  };
  // Pre-seed a user message so the composer appears (app only shows composer
  // when messages.length > 0). This simulates a session started via suggestion.
  session.messages.push({
    role: "user",
    content: "hello",
    timestamp: ts,
  });
  fs.mkdirSync(sessionsDir, { recursive: true });
  fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2));
  fs.writeFileSync(indexPath, JSON.stringify([
    { id, path: sessionPath, createdAt: session.createdAt },
  ], null, 2));
  return id;
}

export async function beforeAll() {
  // Clean slate: remove stale sessions, agent results, captures
  cleanPointerState();
  console.log("  Cleaned stale pointer state");

  // Configure provider to opencode
  try {
    const existing = JSON.parse(fs.readFileSync(settingsPath, "utf-8"));
    existing.provider = "opencode";
    fs.writeFileSync(settingsPath, JSON.stringify(existing, null, 2));
  } catch {
    fs.writeFileSync(settingsPath, JSON.stringify({ provider: "opencode" }, null, 2));
  }

  const testSessionId = createTestSession();
  console.log(`  Pre-created test session: ${testSessionId}`);

  process.env.NODE_ENV = "production";
  const mainEntry = path.join(rootDir, "apps", "desktop", "dist", "main.js");
  app = await electron.launch({
    args: [mainEntry],
    cwd: rootDir,
    env: { ...process.env, NODE_ENV: "production" },
  });
  await wait(5000);
  win = app.windows().find((w) => w.url().startsWith("file://"));
  if (!win) throw new Error("App window not found");
}

export async function afterAll() {
  if (app) await app.close();
}

function $(sel) {
  return win.locator(sel);
}

export default async function run() {
  // ── 1. Empty state should NOT be shown since we have a pre-created session ──
  // The app should restore the session immediately, showing the composer ready.
  await $(".chat-composer__input").waitFor({ state: "visible", timeout: 8000 });
  const emptyVisible = await $(".chat-empty").isVisible().catch(() => false);
  assert(!emptyVisible, "Empty state should not appear when a session is restored");

  // Status should be done (REPLAY_SESSION sets status=done)
  const statusDot = await $(".chat-status__dot").getAttribute("class");
  assert(statusDot.includes("done"), `Expected done status, got "${statusDot}"`);
  console.log("✓ 1. Session restored on launch, status done");

  // ── 2. Composer & textarea ──
  const textarea = $(".chat-composer__input");
  await textarea.waitFor({ state: "visible", timeout: 3000 });
  const placeholder = await textarea.getAttribute("placeholder");
  assert(placeholder && placeholder.length > 0, "Textarea should have a placeholder");

  const sendBtn = $(".chat-composer__send");
  await sendBtn.waitFor({ state: "visible", timeout: 3000 });
  const sendDisabled = await sendBtn.isDisabled();
  assert(sendDisabled, "Send button disabled when textarea is empty");
  console.log("✓ 2. Composer textarea and send button present");

  // ── 3. Type enables send button ──
  await textarea.fill("hello world");
  await wait(200);
  const sendEnabled = await sendBtn.isEnabled();
  assert(sendEnabled, "Send button enabled when text is typed");
  console.log("✓ 3. Typing enables send button");

  // ── 4. Shift+Enter inserts newline ──
  await textarea.fill("");
  await wait(100);
  await textarea.focus();
  await win.keyboard.type("line one");
  await win.keyboard.press("Shift+Enter");
  await win.keyboard.type("line two");
  await wait(200);
  const val = await textarea.inputValue();
  assert(val.includes("\n"), `Shift+Enter should insert newline, got: ${JSON.stringify(val)}`);
  console.log("✓ 4. Shift+Enter inserts newline without sending");

  // ── 5. Clear before send test ──
  await textarea.fill("");
  await wait(100);

  // ── 6. Send message via Enter ──
  const testPrompt = "hello world";
  await textarea.focus();
  await win.keyboard.type(testPrompt);
  await wait(300);

  await win.keyboard.press("Enter");

  // Wait for the user message to appear in the DOM
  let userMsg = "";
  for (let i = 0; i < 30; i++) {
    await wait(500);
    const userMsgs = await $(".chat-msg--user .chat-msg__text").allTextContents().catch(() => []);
    if (userMsgs.length >= 2) {
      userMsg = userMsgs[userMsgs.length - 1];
      if (userMsg && userMsg.includes(testPrompt)) break;
    }
    if (i === 0) console.log("  Waiting for new user message to appear...");
  }
  assert(userMsg.includes(testPrompt),
    `User msg should contain "${testPrompt}", got "${userMsg.substring(0, 50)}"`);
  console.log("✓ 5. Message sent and user message displayed");

  // ── 7. Wait for response ──
  let statusLabel = "";
  let responseText = "";

  for (let i = 0; i < 150; i++) {
    statusLabel = await $(".chat-status__label").textContent();
    if (statusLabel && (
      statusLabel.toLowerCase().includes("completed") ||
      statusLabel.toLowerCase().includes("done") ||
      statusLabel.toLowerCase().includes("error")
    )) {
      break;
    }
    const msgs = await $(".chat-msg--assistant .chat-msg__text")
      .textContent().catch(() => "");
    if (msgs && msgs.length > 3) {
      responseText = msgs;
      if (i > 20) break;
    }
    await wait(1000);
  }

  const assistantText = await $(".chat-msg--assistant .chat-msg__text")
    .textContent().catch(() => "");
  if (assistantText) responseText = assistantText;

  console.log(`  Status: "${statusLabel}", response: ${responseText.length} chars`);

  if (assistantText && assistantText.length > 0) {
    console.log("✓ 6. Assistant response displayed");
  } else if (statusLabel && statusLabel.toLowerCase().includes("error")) {
    console.log(`  ⚠ Provider error (expected without credentials): ${statusLabel}`);
  } else {
    console.log(`  ℹ Response status: ${statusLabel}`);
  }

  // ── 8. Message bubble count ──
  const bubbleCount = await $(".chat-msg").count();
  // Should have at least user bubble, maybe more if response arrived
  assert(bubbleCount >= 1, `Expected at least 1 bubble, got ${bubbleCount}`);
  console.log(`✓ 7. ${bubbleCount} message bubbles rendered`);

  // ── 9. New chat button resets ──
  const resetBtn = $(".chat-header__btn[title='New chat']");
  const hasReset = await resetBtn.isVisible().catch(() => false);
  if (hasReset) {
    await resetBtn.click();
    await wait(2000);

    const emptyRestored = await $(".chat-empty").isVisible().catch(() => false);
    assert(emptyRestored, "Empty state should return after reset");
    const msgsGone = await $(".chat-msgs").isVisible().catch(() => false);
    assert(!msgsGone, "Messages cleared after reset");
    const structGone = await $(".structured-view").isVisible().catch(() => false);
    assert(!structGone, "Structured view should be gone after reset");

    // Composer should still be visible with a new session
    const taAfter = $(".chat-composer__input");
    await taAfter.waitFor({ state: "visible", timeout: 15000 });
    const taDisabledAfter = await taAfter.isDisabled();
    assert(!taDisabledAfter, "Textarea should be enabled after reset (new session)");

    // Type text to enable send button
    await taAfter.focus();
    await win.keyboard.type("new message after reset");
    await wait(500);
    const sendAfterEnabled = await $(".chat-composer__send").isEnabled();
    assert(sendAfterEnabled, "Send button should be enabled with text after reset");
    console.log("✓ 8. New chat button resets to empty, composer ready for new message");
  } else {
    console.log("  ℹ Reset button not visible (state-dependent)");
  }

  // ── 10. Error card / Retry / Dismiss ──
  // The error card appears when provider returns an error.
  // If the provider failed, verify the error card UI works.
  const errorCard = $(".chat-error");
  const hasError = await errorCard.isVisible().catch(() => false);
  if (hasError) {
    const retryBtn = $(".chat-error__btn");
    const retryText = await retryBtn.textContent();
    assert(retryText && (retryText.includes("Retry") || retryText.includes("Dismiss")),
      `Expected Retry/Dismiss buttons, got "${retryText}"`);

    const dismissBtn = $(".chat-error__btn:nth-child(2)");
    if (await dismissBtn.isVisible()) {
      const dismissText = await dismissBtn.textContent();
      assert(dismissText.includes("Dismiss"), `Expected Dismiss button, got "${dismissText}"`);
    }
    console.log("✓ 9. Error card shows Retry and Dismiss buttons");
  } else {
    console.log("  ℹ No error card (provider responded successfully)");
  }

  console.log("\n✓ All chat flow tests passed");
}
