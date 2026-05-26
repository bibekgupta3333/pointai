import { execSync } from "child_process";
import { existsSync } from "fs";
import { AppError } from "../error.js";
import type {
  CapturedContext,
  CaptureMode,
  CaptureSource,
} from "../session/index.js";
import { nowSecs } from "../session/index.js";

function getActiveApp(): { name: string; bundleId: string } {
  try {
    const output = execSync(
      `osascript -e 'tell application "System Events" to get {name, bundle identifier} of first process whose frontmost is true'`,
      { encoding: "utf-8", timeout: 5000 }
    ).trim();
    const parts = output.split(", ");
    return {
      name: parts[0] || "unknown",
      bundleId: parts[1] || "unknown",
    };
  } catch {
    return { name: "unknown", bundleId: "unknown" };
  }
}

function getClipboard(): string {
  try {
    return execSync("pbpaste", { encoding: "utf-8", timeout: 2000 }).trim();
  } catch {
    return "";
  }
}

function getMousePositionOs(): { x: number; y: number } {
  try {
    const output = execSync(
      `osascript -e 'tell application "System Events" to get position of mouse'`,
      { encoding: "utf-8", timeout: 2000 }
    ).trim();
    const parts = output.split(", ");
    return {
      x: parseFloat(parts[0]) || 0,
      y: parseFloat(parts[1]) || 0,
    };
  } catch {
    return { x: 0, y: 0 };
  }
}

export function getCursorPosition(): { x: number; y: number } {
  return getMousePositionOs();
}

export function captureContext(
  mode: CaptureMode
): CapturedContext {
  const { x: cursorX, y: cursorY } = getCursorPosition();
  const { name: appName, bundleId } = getActiveApp();
  const capturedAt = nowSecs();
  const clipboard = getClipboard();

  let selectedText: string;
  let source: CaptureSource;

  switch (mode) {
    case "clipboard":
      selectedText = clipboard;
      source = "clipboard";
      break;
    case "text":
      selectedText = clipboard;
      source = clipboard ? "selection" : "selection";
      break;
    default:
      selectedText = "";
      source = "manual";
  }

  return {
    mode,
    activeApp: appName,
    bundleId,
    cursorX,
    cursorY,
    selectedText,
    regionPath: null,
    source,
    capturedAt,
  };
}

export function captureRegion(
  sound: boolean
): string {
  const ts = Date.now();
  const filename = `region_${ts}.png`;
  const dir = `/tmp/pointer-captures`;
  if (!existsSync(dir)) {
    execSync(`mkdir -p ${dir}`, { stdio: "ignore" });
  }
  const path = `${dir}/${filename}`;

  const cmd = ["screencapture", "-i"];
  if (!sound) cmd.push("-x");
  cmd.push(path);

  try {
    execSync(cmd.join(" "), { stdio: "ignore", timeout: 30000 });
  } catch (err: unknown) {
    throw new AppError({
      code: "CONTEXT_CAPTURE_FAILED",
      message: "Failed to launch screencapture — may need Screen Recording permission",
      recoverable: true,
    });
  }

  if (!existsSync(path)) {
    throw new AppError({
      code: "REGION_CANCELLED",
      message: "Region capture was cancelled",
      recoverable: true,
    });
  }

  return path;
}

export function captureRegionCentered(
  width: number = 400,
  height: number = 400
): string {
  const { x: cx, y: cy } = getCursorPosition();
  const x = Math.round(cx - width / 2);
  const y = Math.round(cy - height / 2);
  const ts = Date.now();
  const filename = `region_${ts}.png`;
  const dir = `/tmp/pointer-captures`;
  if (!existsSync(dir)) {
    execSync(`mkdir -p ${dir}`, { stdio: "ignore" });
  }
  const path = `${dir}/${filename}`;

  try {
    execSync(
      `screencapture -R ${x},${y},${width},${height} ${path}`,
      { stdio: "ignore", timeout: 30000 }
    );
  } catch {
    throw new AppError({
      code: "CONTEXT_CAPTURE_FAILED",
      message: "Failed to launch screencapture",
      recoverable: true,
    });
  }

  if (!existsSync(path)) {
    throw new AppError({
      code: "REGION_CANCELLED",
      message: "Region capture was cancelled or region was off-screen",
      recoverable: true,
    });
  }

  return path;
}
