import { describe, it, expect } from "vitest";
import { EVENTS } from "./events.js";

describe("EVENTS", () => {
  it("defines PROVIDER_START", () => {
    expect(EVENTS.PROVIDER_START).toBe("pointer://provider-start");
  });

  it("defines PROVIDER_CHUNK", () => {
    expect(EVENTS.PROVIDER_CHUNK).toBe("pointer://provider-chunk");
  });

  it("defines PROVIDER_DONE", () => {
    expect(EVENTS.PROVIDER_DONE).toBe("pointer://provider-done");
  });

  it("defines PROVIDER_ERROR", () => {
    expect(EVENTS.PROVIDER_ERROR).toBe("pointer://provider-error");
  });

  it("defines SESSION_UPDATED", () => {
    expect(EVENTS.SESSION_UPDATED).toBe("pointer://session-updated");
  });

  it("defines SELECTION_DETECTED", () => {
    expect(EVENTS.SELECTION_DETECTED).toBe("pointer://selection-detected");
  });

  it("defines HOTKEY_TRIGGERED", () => {
    expect(EVENTS.HOTKEY_TRIGGERED).toBe("pointer://hotkey-triggered");
  });

  it("defines SETTINGS_CHANGED", () => {
    expect(EVENTS.SETTINGS_CHANGED).toBe("pointer://settings-changed");
  });

  it("defines ACCESSIBILITY_CHANGED", () => {
    expect(EVENTS.ACCESSIBILITY_CHANGED).toBe("pointer://accessibility-changed");
  });

  it("defines WINDOW_STATE_CHANGED", () => {
    expect(EVENTS.WINDOW_STATE_CHANGED).toBe("pointer://window-state-changed");
  });

  it("defines SUGGESTION_READY", () => {
    expect(EVENTS.SUGGESTION_READY).toBe("pointer://suggestion-ready");
  });

  it("defines TOOL_APPROVAL_REQUIRED", () => {
    expect(EVENTS.TOOL_APPROVAL_REQUIRED).toBe("pointer://tool-approval-required");
  });

  it("defines TOOL_EXECUTED", () => {
    expect(EVENTS.TOOL_EXECUTED).toBe("pointer://tool-executed");
  });

  it("defines TOOL_DENIED", () => {
    expect(EVENTS.TOOL_DENIED).toBe("pointer://tool-denied");
  });

  it("defines DOWNLOAD_PROGRESS", () => {
    expect(EVENTS.DOWNLOAD_PROGRESS).toBe("pointer://download-progress");
  });

  it("defines UPDATE_AVAILABLE", () => {
    expect(EVENTS.UPDATE_AVAILABLE).toBe("pointer://update-available");
  });

  it("defines UPDATE_DOWNLOAD_PROGRESS", () => {
    expect(EVENTS.UPDATE_DOWNLOAD_PROGRESS).toBe("pointer://update-download-progress");
  });

  it("defines UPDATE_DOWNLOADED", () => {
    expect(EVENTS.UPDATE_DOWNLOADED).toBe("pointer://update-downloaded");
  });

  it("all event names use pointer:// prefix", () => {
    for (const key of Object.keys(EVENTS)) {
      expect(EVENTS[key as keyof typeof EVENTS]).toMatch(/^pointer:\/\//);
    }
  });

  it("all values are strings", () => {
    for (const v of Object.values(EVENTS)) {
      expect(typeof v).toBe("string");
    }
  });
});
