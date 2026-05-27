import { describe, it, expect } from "vitest";
import { reducer, INITIAL_STATE } from "./state.js";

describe("reducer", () => {
  it("returns initial state for unknown action", () => {
    const result = reducer(INITIAL_STATE, { type: "UNKNOWN" } as any);
    expect(result).toBe(INITIAL_STATE);
  });

  it("handles SET_STATUS", () => {
    const result = reducer(INITIAL_STATE, { type: "SET_STATUS", status: "streaming", statusText: "Streaming..." });
    expect(result.status).toBe("streaming");
    expect(result.statusText).toBe("Streaming...");
  });

  it("SET_STATUS defaults statusText when not provided", () => {
    const result = reducer(INITIAL_STATE, { type: "SET_STATUS", status: "done" });
    expect(result.statusText).toBe("Ready");
  });

  it("handles SET_SESSION", () => {
    const result = reducer(INITIAL_STATE, { type: "SET_SESSION", sessionId: "ses_123", provider: "claude" });
    expect(result.sessionId).toBe("ses_123");
    expect(result.provider).toBe("claude");
  });

  it("handles SET_CONTEXT", () => {
    const context = { activeApp: "Terminal", selectedText: "hello" } as any;
    const result = reducer(INITIAL_STATE, { type: "SET_CONTEXT", context });
    expect(result.context).toBe(context);
  });

  it("handles APPEND_CHUNK by appending to last assistant message", () => {
    const state = {
      ...INITIAL_STATE,
      messages: [{ role: "assistant" as const, content: "Hel", timestamp: 1000 }],
    };
    const result = reducer(state, { type: "APPEND_CHUNK", chunk: "lo" });
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].content).toBe("Hello");
  });

  it("APPEND_CHUNK creates new assistant message when last is not assistant", () => {
    const state = {
      ...INITIAL_STATE,
      messages: [{ role: "user" as const, content: "Hi", timestamp: 1000 }],
    };
    const result = reducer(state, { type: "APPEND_CHUNK", chunk: "Hello" });
    expect(result.messages).toHaveLength(2);
    expect(result.messages[1].role).toBe("assistant");
    expect(result.messages[1].content).toBe("Hello");
  });

  it("handles ADD_MESSAGE", () => {
    const result = reducer(INITIAL_STATE, {
      type: "ADD_MESSAGE",
      role: "user",
      content: "What is this?",
      timestamp: 1000,
    });
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0].role).toBe("user");
    expect(result.messages[0].content).toBe("What is this?");
  });

  it("handles SET_ERROR", () => {
    const error = { code: "TEST_ERR", message: "Something broke" } as any;
    const result = reducer(INITIAL_STATE, { type: "SET_ERROR", error });
    expect(result.error).toBe(error);
    expect(result.status).toBe("error");
    expect(result.statusText).toBe("Something broke");
  });

  it("handles CLEAR_ERROR", () => {
    const state = {
      ...INITIAL_STATE,
      error: { code: "ERR", message: "fail" } as any,
      status: "error" as const,
      messages: [{ role: "user" as const, content: "hi", timestamp: 1000 }],
    };
    const result = reducer(state, { type: "CLEAR_ERROR" });
    expect(result.error).toBeNull();
    expect(result.status).toBe("done");
  });

  it("CLEAR_ERROR sets status to idle when no messages", () => {
    const state = { ...INITIAL_STATE, error: { code: "ERR", message: "fail" } as any, status: "error" as const };
    const result = reducer(state, { type: "CLEAR_ERROR" });
    expect(result.status).toBe("idle");
  });

  it("handles REPLAY_SESSION", () => {
    const messages = [{ role: "user" as const, content: "hi", timestamp: 1000 }];
    const context = { activeApp: "Terminal" } as any;
    const result = reducer(INITIAL_STATE, {
      type: "REPLAY_SESSION",
      sessionId: "ses_old",
      provider: "anthropic",
      context,
      messages,
    });
    expect(result.sessionId).toBe("ses_old");
    expect(result.provider).toBe("anthropic");
    expect(result.context).toBe(context);
    expect(result.messages).toBe(messages);
    expect(result.status).toBe("done");
    expect(result.error).toBeNull();
  });

  it("handles RESET", () => {
    const state = {
      ...INITIAL_STATE,
      sessionId: "ses_123",
      messages: [{ role: "user" as const, content: "hi", timestamp: 1000 }],
    };
    const result = reducer(state, { type: "RESET" });
    expect(result).toEqual(INITIAL_STATE);
  });

  it("preserves other state fields when updating one field", () => {
    const state = { ...INITIAL_STATE, sessionId: "ses_123", provider: "claude" };
    const result = reducer(state, { type: "SET_STATUS", status: "streaming" });
    expect(result.sessionId).toBe("ses_123");
    expect(result.provider).toBe("claude");
    expect(result.status).toBe("streaming");
  });
});
