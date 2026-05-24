import { describe, it, expect } from "vitest";
import { reducer, INITIAL_STATE, type AppState, type AppError, type PendingApproval, type ToolActivityEvent, type ContextInfo } from "./state";

const makeMsg = (role: "user" | "assistant" | "system", content: string, ts = 1000) => ({ role, content, timestamp: ts });
const makeErr = (code = "E_TEST", message = "test", recoverable = false): AppError => ({ code, message, recoverable });
const makeCtx = (overrides?: Partial<ContextInfo>): ContextInfo => ({
  activeApp: "test",
  cursorX: 0,
  cursorY: 0,
  selectedText: "",
  regionPath: null,
  ...overrides,
});

describe("reducer", () => {
  it("returns initial state for RESET", () => {
    const dirty: AppState = { ...INITIAL_STATE, sessionId: "s1", messages: [makeMsg("user", "hello")] };
    expect(reducer(dirty, { type: "RESET" })).toEqual(INITIAL_STATE);
  });

  it("returns unchanged state for unknown action", () => {
    expect(reducer(INITIAL_STATE, { type: "UNKNOWN" } as never)).toBe(INITIAL_STATE);
  });

  describe("SET_STATUS", () => {
    it("updates status and statusText", () => {
      const s = reducer(INITIAL_STATE, { type: "SET_STATUS", status: "streaming", statusText: "Thinking..." });
      expect(s.status).toBe("streaming");
      expect(s.statusText).toBe("Thinking...");
    });

    it("keeps existing statusText when not provided", () => {
      const withText = { ...INITIAL_STATE, statusText: "Hello" };
      const s = reducer(withText, { type: "SET_STATUS", status: "done" });
      expect(s.statusText).toBe("Hello");
    });
  });

  describe("SET_SESSION", () => {
    it("sets sessionId and provider", () => {
      const s = reducer(INITIAL_STATE, { type: "SET_SESSION", sessionId: "abc", provider: "opencode" });
      expect(s.sessionId).toBe("abc");
      expect(s.provider).toBe("opencode");
    });
  });

  describe("SET_CONTEXT", () => {
    it("sets context info", () => {
      const ctx = makeCtx({ activeApp: "Code", selectedText: "foo" });
      const s = reducer(INITIAL_STATE, { type: "SET_CONTEXT", context: ctx });
      expect(s.context).toEqual(ctx);
    });
  });

  describe("ADD_MESSAGE", () => {
    it("appends a message", () => {
      const msg = makeMsg("user", "hello", 500);
      const s = reducer(INITIAL_STATE, { type: "ADD_MESSAGE", ...msg });
      expect(s.messages).toHaveLength(1);
      expect(s.messages[0]).toEqual(msg);
    });

    it("preserves existing messages", () => {
      const one = makeMsg("user", "hi", 100);
      const after = reducer({ ...INITIAL_STATE, messages: [one] }, { type: "ADD_MESSAGE", ...makeMsg("assistant", "hey", 200) });
      expect(after.messages).toHaveLength(2);
      expect(after.messages[0]).toEqual(one);
    });
  });

  describe("APPEND_CHUNK", () => {
    it("appends to last assistant message", () => {
      const existing = [makeMsg("user", "hi", 100), makeMsg("assistant", "hel", 200)];
      const s = reducer({ ...INITIAL_STATE, messages: existing }, { type: "APPEND_CHUNK", chunk: "lo" });
      expect(s.messages).toHaveLength(2);
      expect(s.messages[1].content).toBe("hello");
    });

    it("creates new assistant message when last is not assistant", () => {
      const s = reducer(INITIAL_STATE, { type: "APPEND_CHUNK", chunk: "hello" });
      expect(s.messages).toHaveLength(1);
      expect(s.messages[0].role).toBe("assistant");
      expect(s.messages[0].content).toBe("hello");
    });

    it("creates new assistant message when last is user", () => {
      const existing = [makeMsg("user", "hi", 100)];
      const s = reducer({ ...INITIAL_STATE, messages: existing }, { type: "APPEND_CHUNK", chunk: "hey" });
      expect(s.messages).toHaveLength(2);
      expect(s.messages[1].role).toBe("assistant");
      expect(s.messages[1].content).toBe("hey");
    });
  });

  describe("SET_ERROR / CLEAR_ERROR", () => {
    it("sets error and transitions to error status", () => {
      const err = makeErr("E_TEST", "Something broke");
      const s = reducer(INITIAL_STATE, { type: "SET_ERROR", error: err });
      expect(s.error).toEqual(err);
      expect(s.status).toBe("error");
      expect(s.statusText).toBe("Something broke");
    });

    it("clears error and returns to idle when no messages", () => {
      const withErr = { ...INITIAL_STATE, error: makeErr(), status: "error" as const };
      const s = reducer(withErr, { type: "CLEAR_ERROR" });
      expect(s.error).toBeNull();
      expect(s.status).toBe("idle");
    });

    it("clears error and returns to done when messages exist", () => {
      const withErr = { ...INITIAL_STATE, error: makeErr(), status: "error" as const, messages: [makeMsg("user", "hi")] };
      const s = reducer(withErr, { type: "CLEAR_ERROR" });
      expect(s.status).toBe("done");
    });
  });

  describe("REPLAY_SESSION", () => {
    it("restores session state", () => {
      const msgs = [makeMsg("user", "hello")];
      const ctx = makeCtx({ activeApp: "Code" });
      const s = reducer(INITIAL_STATE, {
        type: "REPLAY_SESSION",
        sessionId: "s1",
        provider: "openai",
        context: ctx,
        messages: msgs,
      });
      expect(s.sessionId).toBe("s1");
      expect(s.provider).toBe("openai");
      expect(s.context).toEqual(ctx);
      expect(s.messages).toEqual(msgs);
      expect(s.status).toBe("done");
      expect(s.statusText).toBe("Ready");
      expect(s.error).toBeNull();
    });

    it("clears any existing error", () => {
      const dirty = { ...INITIAL_STATE, error: makeErr() };
      const s = reducer(dirty, {
        type: "REPLAY_SESSION",
        sessionId: "s1",
        provider: "p",
        context: makeCtx(),
        messages: [],
      });
      expect(s.error).toBeNull();
    });
  });

  describe("SET_PENDING_APPROVAL / CLEAR_PENDING_APPROVAL", () => {
    it("sets pending approval", () => {
      const pa: PendingApproval = { toolName: "write_file", command: "write", arguments: "{}" };
      const s = reducer(INITIAL_STATE, { type: "SET_PENDING_APPROVAL", pendingApproval: pa });
      expect(s.pendingApproval).toEqual(pa);
    });

    it("clears pending approval", () => {
      const withPa = { ...INITIAL_STATE, pendingApproval: { toolName: "t", command: "c", arguments: "{}" } as PendingApproval };
      const s = reducer(withPa, { type: "CLEAR_PENDING_APPROVAL" });
      expect(s.pendingApproval).toBeNull();
    });
  });

  describe("SET_TOOL_ACTIVITY", () => {
    it("sets tool activity", () => {
      const ta: ToolActivityEvent = { toolName: "run_terminal", status: "running" };
      const s = reducer(INITIAL_STATE, { type: "SET_TOOL_ACTIVITY", toolActivity: ta });
      expect(s.toolActivity).toEqual(ta);
    });

    it("clears tool activity on null", () => {
      const withTa = { ...INITIAL_STATE, toolActivity: { toolName: "t", status: "completed" as const } };
      const s = reducer(withTa, { type: "SET_TOOL_ACTIVITY", toolActivity: null });
      expect(s.toolActivity).toBeNull();
    });
  });
});
