import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { existsSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { StorageLayout } from "../storage.js";
import {
  generateId,
  nowSecs,
  computePreview,
  toSummary,
  saveSession,
  loadSession,
  loadLastSession,
  listSessions,
  clearHistory,
} from "./index.js";

describe("session", () => {
  let tmpRoot: string;
  let storage: StorageLayout;

  const makeSession = (overrides = {}) => ({
    id: "ses_test1",
    mode: "text" as const,
    provider: "anthropic",
    status: "active" as const,
    context: {
      mode: "text" as const,
      activeApp: "com.apple.Terminal",
      bundleId: "com.apple.Terminal",
      cursorX: 100,
      cursorY: 200,
      selectedText: "hello",
      regionPath: null,
      source: "selection" as const,
      capturedAt: Date.now(),
    },
    messages: [
      { role: "user" as const, content: "What is this?", timestamp: Date.now() },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...overrides,
  });

  beforeEach(() => {
    tmpRoot = join(tmpdir(), `pointer-session-test-${Date.now()}`);
    storage = new StorageLayout(tmpRoot);
  });

  afterEach(() => {
    if (existsSync(tmpRoot)) {
      rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  describe("generateId", () => {
    it("generates an id with ses_ prefix", () => {
      const id = generateId();
      expect(id.startsWith("ses_")).toBe(true);
    });

    it("generates an id containing a unix timestamp", () => {
      const id = generateId();
      const num = Number(id.replace("ses_", ""));
      expect(num).toBeGreaterThan(1700000000000);
    });
  });

  describe("nowSecs", () => {
    it("returns a positive number", () => {
      expect(nowSecs()).toBeGreaterThan(1700000000);
    });
  });

  describe("computePreview", () => {
    it("returns first user message content", () => {
      const session = makeSession();
      expect(computePreview(session)).toBe("What is this?");
    });

    it("falls back to assistant message", () => {
      const session = makeSession({
        messages: [
          { role: "assistant" as const, content: "Assistant reply", timestamp: Date.now() },
        ],
      });
      expect(computePreview(session)).toBe("Assistant reply");
    });

    it("returns empty string when no messages", () => {
      const session = makeSession({ messages: [] });
      expect(computePreview(session)).toBe("");
    });

    it("truncates long messages with ellipsis", () => {
      const longContent = "x".repeat(200);
      const session = makeSession({
        messages: [
          { role: "user" as const, content: longContent, timestamp: Date.now() },
        ],
      });
      const preview = computePreview(session);
      expect(preview.length).toBeLessThanOrEqual(123);
      expect(preview.endsWith("...")).toBe(true);
    });

    it("skips empty user messages and uses the next user message", () => {
      const session = makeSession({
        messages: [
          { role: "user" as const, content: "", timestamp: Date.now() },
          { role: "user" as const, content: "actual question", timestamp: Date.now() },
        ],
      });
      expect(computePreview(session)).toBe("actual question");
    });
  });

  describe("toSummary", () => {
    it("converts session to summary", () => {
      const session = makeSession();
      const summary = toSummary(session);
      expect(summary.id).toBe("ses_test1");
      expect(summary.mode).toBe("text");
      expect(summary.provider).toBe("anthropic");
      expect(summary.status).toBe("active");
      expect(summary.preview).toBe("What is this?");
      expect(summary.createdAt).toBe(session.createdAt);
    });
  });

  describe("saveSession / loadSession", () => {
    it("saves and loads a session", () => {
      storage.ensureDirs();
      const session = makeSession();
      saveSession(storage, session);
      const loaded = loadSession(storage, "ses_test1");
      expect(loaded.id).toBe("ses_test1");
      expect(loaded.provider).toBe("anthropic");
      expect(loaded.messages).toHaveLength(1);
    });

    it("throws SESSION_NOT_FOUND for missing session", () => {
      expect(() => loadSession(storage, "ses_nonexistent")).toThrow("Session ses_nonexistent not found");
    });

    it("throws SESSION_CORRUPT for corrupt file", () => {
      storage.ensureDirs();
      writeFileSync(storage.sessionFile("ses_bad"), "not json", "utf-8");
      expect(() => loadSession(storage, "ses_bad")).toThrow("is corrupted");
    });
  });

  describe("loadLastSession", () => {
    it("throws when no sessions exist", () => {
      storage.ensureDirs();
      expect(() => loadLastSession(storage)).toThrow("No sessions found");
    });

    it("loads the most recent session", () => {
      storage.ensureDirs();
      saveSession(storage, makeSession({ id: "ses_old", createdAt: 1000 }));
      saveSession(storage, makeSession({ id: "ses_new", createdAt: 2000 }));
      const loaded = loadLastSession(storage);
      expect(loaded.id).toBe("ses_new");
    });
  });

  describe("listSessions", () => {
    it("returns empty when no sessions exist", () => {
      storage.ensureDirs();
      expect(listSessions(storage)).toEqual([]);
    });

    it("lists sessions in reverse chronological order", () => {
      storage.ensureDirs();
      saveSession(storage, makeSession({ id: "ses_1", createdAt: 1000 }));
      saveSession(storage, makeSession({ id: "ses_2", createdAt: 2000 }));
      const list = listSessions(storage);
      expect(list).toHaveLength(2);
      expect(list[0].id).toBe("ses_2");
      expect(list[1].id).toBe("ses_1");
    });

    it("respects limit parameter", () => {
      storage.ensureDirs();
      saveSession(storage, makeSession({ id: "ses_1", createdAt: 1000 }));
      saveSession(storage, makeSession({ id: "ses_2", createdAt: 2000 }));
      expect(listSessions(storage, 1)).toHaveLength(1);
    });

    it("rebuilds index when index is missing", () => {
      storage.ensureDirs();
      saveSession(storage, makeSession({ id: "ses_1", createdAt: 1000 }));
      saveSession(storage, makeSession({ id: "ses_2", createdAt: 2000 }));
      rmSync(storage.sessionIndexFile());
      const list = listSessions(storage);
      expect(list).toHaveLength(2);
    });
  });

  describe("clearHistory", () => {
    it("clears sessions dir when scope is sessions", () => {
      storage.ensureDirs();
      saveSession(storage, makeSession({ id: "ses_1" }));
      expect(existsSync(storage.sessionsDir())).toBe(true);
      clearHistory(storage, "sessions");
      expect(listSessions(storage)).toHaveLength(0);
    });

    it("clears all dirs when scope is all", () => {
      storage.ensureDirs();
      saveSession(storage, makeSession({ id: "ses_1" }));
      clearHistory(storage, "all");
      expect(listSessions(storage)).toHaveLength(0);
    });

    it("throws for invalid scope", () => {
      expect(() => clearHistory(storage, "invalid")).toThrow("Scope must be one of");
    });
  });
});
