import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { existsSync, rmSync, readFileSync, mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";

let mockPointerRoot: string;

vi.mock("./paths.js", () => ({
  homeDir: () => tmpdir(),
  pointerRoot: () => mockPointerRoot,
}));

import { loadSettings, saveSettings, getDefaultSettings, migrateFromLegacy } from "./settings.js";

describe("settings", () => {
  beforeEach(() => {
    mockPointerRoot = join(tmpdir(), `.pointer-test-settings-${Date.now()}`);
    mkdirSync(mockPointerRoot, { recursive: true });
  });

  afterEach(() => {
    if (existsSync(mockPointerRoot)) {
      rmSync(mockPointerRoot, { recursive: true, force: true });
    }
  });

  describe("getDefaultSettings", () => {
    it("returns default settings object", () => {
      const defaults = getDefaultSettings();
      expect(defaults.theme).toBe("dark");
      expect(defaults.dockMode).toBe("cursor");
      expect(defaults.triggerMode).toBe("hotkey");
      expect(defaults.hotkey).toBe("Alt+Space");
      expect(defaults.provider).toBe("anthropic");
      expect(defaults.model).toBe("claude-sonnet-4-20250514");
      expect(defaults.opacity).toBe(0.95);
      expect(defaults.miniWindowWidth).toBe(180);
      expect(defaults.miniWindowHeight).toBe(48);
      expect(defaults.privacy.redactSensitiveData).toBe(true);
      expect(defaults.privacy.allowClipboardAccess).toBe(true);
    });
  });

  describe("loadSettings", () => {
    it("creates file and returns defaults when no file exists", () => {
      const settings = loadSettings();
      expect(settings.theme).toBe("dark");
      expect(settings.provider).toBe("anthropic");
      expect(settings.hotkey).toBe("Alt+Space");
    });

    it("loads settings from file merged with defaults", () => {
      writeFileSync(join(mockPointerRoot, "settings.json"), JSON.stringify({ theme: "light" }), "utf-8");
      const settings = loadSettings();
      expect(settings.theme).toBe("light");
      expect(settings.provider).toBe("anthropic");
    });

    it("loads persisted settings after save", () => {
      const saved = saveSettings({ theme: "light", hotkey: "Ctrl+Space" });
      expect(saved.theme).toBe("light");
      expect(saved.hotkey).toBe("Ctrl+Space");

      const loaded = loadSettings();
      expect(loaded.theme).toBe("light");
      expect(loaded.hotkey).toBe("Ctrl+Space");
    });

    it("merges partial settings with defaults", () => {
      writeFileSync(join(mockPointerRoot, "settings.json"), JSON.stringify({}), "utf-8");
      const saved = saveSettings({ provider: "openai" });
      expect(saved.theme).toBe("dark");
      expect(saved.provider).toBe("openai");
      expect(saved.dockMode).toBe("cursor");
    });

    it("preserves privacy sub-object when partially updated", () => {
      writeFileSync(join(mockPointerRoot, "settings.json"), JSON.stringify({}), "utf-8");
      saveSettings({ theme: "light" });
      const loaded = loadSettings();
      expect(loaded.privacy.redactSensitiveData).toBe(true);
      expect(loaded.privacy.allowScreenCapture).toBe(true);
    });
  });

  describe("saveSettings", () => {
    it("sets updatedAt timestamp", () => {
      writeFileSync(join(mockPointerRoot, "settings.json"), JSON.stringify({}), "utf-8");
      const saved = saveSettings({});
      expect(saved.updatedAt).toBeTruthy();
      expect(typeof saved.updatedAt).toBe("string");
    });

    it("persists to disk", () => {
      writeFileSync(join(mockPointerRoot, "settings.json"), JSON.stringify({}), "utf-8");
      saveSettings({ theme: "light" });
      const raw = readFileSync(join(mockPointerRoot, "settings.json"), "utf-8");
      const parsed = JSON.parse(raw);
      expect(parsed.theme).toBe("light");
    });
  });

  describe("migrateFromLegacy", () => {
    it("returns false when no legacy file exists", () => {
      expect(migrateFromLegacy()).toBe(false);
    });
  });
});
