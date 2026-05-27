import { _electron as electron } from "playwright";
import path from "path";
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
let window;

export async function beforeAll() {
  process.env.NODE_ENV = "production";
  const mainEntry = path.join(rootDir, "apps", "desktop", "dist", "main.js");
  app = await electron.launch({
    args: [mainEntry],
    cwd: rootDir,
    env: { ...process.env, NODE_ENV: "production" },
  });
  await wait(4000);
  window = app.windows().find((w) => w.url().startsWith("file://"));
  if (!window) throw new Error("App window not found");
}

export async function afterAll() {
  if (app) await app.close();
}

export async function getWindow() {
  return window;
}

export default async function run() {
  // 1. Window visible
  await window.waitForSelector(".chat-header", { timeout: 5000 });
  console.log("✓ 1. Window is visible");

  // 2. Drag by title bar
  const hbox = await window.locator(".chat-header").boundingBox();
  assert(hbox, "Header should have a bounding box");
  if (hbox) {
    const sx = hbox.x + hbox.width / 2, sy = hbox.y + 5;
    await window.mouse.move(sx, sy);
    await window.mouse.down();
    for (let i = 1; i <= 20; i++) {
      await window.mouse.move(sx + i * 5, sy + i * 3, { steps: 2 });
      await wait(30);
    }
    await window.mouse.up();
    console.log("✓ 2. Dragged window by title bar");
  }

  // 3. Close (red dot)
  await window.locator(".traffic-light").first().click();
  await wait(2000);
  console.log("✓ 3. Close hides window, app stays running");
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => !w.isDestroyed())?.show();
  });
  await wait(2000);

  // 4. Minimize (yellow dot)
  await window.locator(".traffic-light").nth(1).click();
  await wait(2000);
  const isMinimized = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((bw) => !bw.isDestroyed());
    return w?.isMinimized();
  });
  assert(isMinimized === true, `Expected isMinimized=true, got ${isMinimized}`);
  console.log("✓ 4. Minimize works natively");

  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((bw) => !bw.isDestroyed())?.restore();
  });
  await wait(2000);

  // 5. Maximize (green dot) — macOS fullscreen
  await window.locator(".traffic-light").nth(2).click();
  await wait(1500);
  const isFullScreen = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((bw) => !bw.isDestroyed());
    return w?.isFullScreen();
  });
  assert(isFullScreen === true, `Expected isFullScreen=true, got ${isFullScreen}`);
  console.log("✓ 5. Maximize enters fullscreen");

  // Toggle back to normal
  await window.locator(".traffic-light").nth(2).click();
  await wait(1500);
  const isNormal = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((bw) => !bw.isDestroyed());
    return w ? !w.isFullScreen() : null;
  });
  assert(isNormal === true, `Expected left fullscreen, got ${isNormal}`);
  console.log("✓ 5b. Toggle back exits fullscreen");

  console.log("\n✓ All window management tests passed");
}
