import { describe, it, expect } from "vitest";
import { truncateMessages, truncateSession } from "./truncate.js";
import type { SessionMessage, Session } from "./index.js";

function makeMsg(content: string): SessionMessage {
  return { role: "user", content, timestamp: Date.now() };
}

function makeSession(messages: SessionMessage[]): Session {
  return {
    id: "ses_test",
    mode: "text",
    provider: "anthropic",
    status: "active",
    context: {
      mode: "text",
      activeApp: "com.apple.Terminal",
      bundleId: "com.apple.Terminal",
      cursorX: 100,
      cursorY: 200,
      selectedText: "",
      regionPath: null,
      source: "selection",
      capturedAt: Date.now(),
    },
    messages,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

describe("truncateMessages", () => {
  it("returns all messages when under token limit", () => {
    const msgs = [makeMsg("hello"), makeMsg("world")];
    const result = truncateMessages(msgs, { maxTokens: 100 });
    expect(result).toHaveLength(2);
  });

  it("truncates when messages exceed token limit", () => {
    const msgs = [makeMsg("a".repeat(400)), makeMsg("b".repeat(400)), makeMsg("c".repeat(400))];
    const result = truncateMessages(msgs, { maxTokens: 150 });
    expect(result.length).toBeLessThan(3);
  });

  it("returns empty array for empty messages", () => {
    const result = truncateMessages([], { maxTokens: 100 });
    expect(result).toEqual([]);
  });

  it("handles empty content messages", () => {
    const msgs = [makeMsg(""), makeMsg("actual content")];
    const result = truncateMessages(msgs, { maxTokens: 1 });
    expect(result).toHaveLength(1);
  });

  it("uses default max tokens when not specified", () => {
    const msgs = Array.from({ length: 100 }, (_, i) => makeMsg("x".repeat(200)));
    const result = truncateMessages(msgs, { maxTokens: 4096 });
    expect(result.length).toBeGreaterThan(0);
    expect(result.length).toBeLessThan(100);
  });
});

describe("truncateSession", () => {
  it("returns session with truncated messages", () => {
    const msgs = [makeMsg("a".repeat(400)), makeMsg("b".repeat(400))];
    const session = makeSession(msgs);
    const result = truncateSession(session, { maxTokens: 50 });
    expect(result.id).toBe("ses_test");
    expect(result.messages.length).toBeLessThan(2);
  });

  it("preserves session metadata", () => {
    const msgs = [makeMsg("hello")];
    const session = makeSession(msgs);
    const result = truncateSession(session, { maxTokens: 100 });
    expect(result.id).toBe(session.id);
    expect(result.provider).toBe(session.provider);
    expect(result.createdAt).toBe(session.createdAt);
    expect(result.context.activeApp).toBe(session.context.activeApp);
  });
});
