import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdirSync, writeFileSync, existsSync, rmSync, readFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { StorageLayout } from "./storage.js";

describe("StorageLayout", () => {
  let tmpRoot: string;
  let storage: StorageLayout;

  beforeEach(() => {
    tmpRoot = join(tmpdir(), `pointer-test-${Date.now()}`);
    storage = new StorageLayout(tmpRoot);
  });

  afterEach(() => {
    if (existsSync(tmpRoot)) {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  describe("path methods", () => {
    it("rootDir returns configured root", () => {
      expect(storage.rootDir()).toBe(tmpRoot);
    });

    it("sessionsDir returns sessions subdirectory", () => {
      expect(storage.sessionsDir()).toBe(join(tmpRoot, "sessions"));
    });

    it("sessionFile returns path with id", () => {
      expect(storage.sessionFile("ses_123")).toBe(join(tmpRoot, "sessions", "ses_123.json"));
    });

    it("sessionIndexFile returns index path", () => {
      expect(storage.sessionIndexFile()).toBe(join(tmpRoot, "sessions", "index.json"));
    });

    it("capturesDir returns captures path", () => {
      expect(storage.capturesDir()).toBe(join(tmpRoot, "captures"));
    });

    it("logsDir returns logs path", () => {
      expect(storage.logsDir()).toBe(join(tmpRoot, "logs"));
    });

    it("settingsFile returns settings path", () => {
      expect(storage.settingsFile()).toBe(join(tmpRoot, "settings.json"));
    });

    it("drawerDir returns drawer path", () => {
      expect(storage.drawerDir()).toBe(join(tmpRoot, "drawer"));
    });
  });

  describe("ensureDirs", () => {
    it("creates all required directories", () => {
      storage.ensureDirs();
      expect(existsSync(join(tmpRoot, "sessions"))).toBe(true);
      expect(existsSync(join(tmpRoot, "captures"))).toBe(true);
      expect(existsSync(join(tmpRoot, "logs"))).toBe(true);
      expect(existsSync(join(tmpRoot, "drawer"))).toBe(true);
    });

    it("does not throw when dirs already exist", () => {
      storage.ensureDirs();
      expect(() => storage.ensureDirs()).not.toThrow();
    });
  });

  describe("session index", () => {
    it("returns empty array when no index exists", () => {
      expect(storage.readSessionIndex()).toEqual([]);
    });

    it("reads and writes session index", () => {
      storage.ensureDirs();
      const entries = [
        { id: "ses_1", provider: "anthropic", model: "claude", createdAt: 1000, messageCount: 2, preview: "hi" },
      ];
      storage.writeSessionIndex(entries);
      expect(storage.readSessionIndex()).toEqual(entries);
    });

    it("returns empty array for corrupt index", () => {
      storage.ensureDirs();
      writeFileSync(storage.sessionIndexFile(), "not json", "utf-8");
      expect(storage.readSessionIndex()).toEqual([]);
    });
  });

  describe("session files", () => {
    it("returns null for non-existent session", () => {
      expect(storage.readSessionFile("nonexistent")).toBeNull();
    });

    it("reads a written session file", () => {
      storage.ensureDirs();
      const data = { id: "ses_1", messages: [] };
      writeFileSync(storage.sessionFile("ses_1"), JSON.stringify(data), "utf-8");
      expect(storage.readSessionFile("ses_1")).toEqual(data);
    });

    it("returns null for corrupt session file", () => {
      storage.ensureDirs();
      writeFileSync(storage.sessionFile("ses_bad"), "not json", "utf-8");
      expect(storage.readSessionFile("ses_bad")).toBeNull();
    });

    it("listSessionFiles returns only session files", () => {
      storage.ensureDirs();
      writeFileSync(storage.sessionFile("ses_1"), "{}", "utf-8");
      writeFileSync(storage.sessionFile("ses_2"), "{}", "utf-8");
      writeFileSync(storage.sessionIndexFile(), "[]", "utf-8");
      const files = storage.listSessionFiles();
      expect(files).toHaveLength(2);
      expect(files.every((f) => f.endsWith(".json"))).toBe(true);
      expect(files.every((f) => f !== "index.json")).toBe(true);
    });

    it("listSessionFiles returns empty when sessions dir missing", () => {
      expect(storage.listSessionFiles()).toEqual([]);
    });
  });
});
