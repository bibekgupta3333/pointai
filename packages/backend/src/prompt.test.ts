import { describe, it, expect } from "vitest";
import { buildTextPrompt, buildRegionPrompt } from "./prompt.js";

const baseContext = {
  activeApp: "com.apple.Terminal",
  cursorX: 100,
  cursorY: 200,
  selectedText: "",
  regionPath: null,
};

const baseMessages = [
  { role: "user" as const, content: "What is this?", timestamp: 1000 },
  { role: "assistant" as const, content: "This is a file.", timestamp: 2000 },
];

describe("buildTextPrompt", () => {
  it("includes context header", () => {
    const result = buildTextPrompt(baseContext, []);
    expect(result).toContain("App: com.apple.Terminal");
    expect(result).toContain("Cursor: (100, 200)");
  });

  it("includes selected text when present", () => {
    const ctx = { ...baseContext, selectedText: "hello world" };
    const result = buildTextPrompt(ctx, []);
    expect(result).toContain("Selected text:");
    expect(result).toContain("hello world");
  });

  it("omits selected text section when empty", () => {
    const result = buildTextPrompt(baseContext, []);
    expect(result).not.toContain("Selected text:");
  });

  it("includes recent messages within history limit", () => {
    const result = buildTextPrompt(baseContext, baseMessages);
    expect(result).toContain("User:");
    expect(result).toContain("What is this?");
    expect(result).toContain("Assistant:");
    expect(result).toContain("This is a file.");
  });

  it("truncates excess history beyond 10 messages", () => {
    const manyMessages = Array.from({ length: 15 }, (_, i) => ({
      role: "user" as const,
      content: `Message ${i}`,
      timestamp: 1000 + i,
    }));
    const result = buildTextPrompt(baseContext, manyMessages);
    expect(result).toContain("earlier messages omitted");
    expect(result).not.toContain("Message 0");
    expect(result).toContain("Message 14");
  });

  it("truncates total prompt at MAX_PROMPT_LENGTH", () => {
    const longContext = {
      ...baseContext,
      selectedText: "x".repeat(9000),
    };
    const result = buildTextPrompt(longContext, []);
    expect(result).toContain("[truncated 7000 chars]");
  });

  it("handles empty messages array", () => {
    const result = buildTextPrompt(baseContext, []);
    expect(result).toContain("App:");
    expect(result).not.toContain("User:");
  });

  it("truncates individual messages over 2000 chars", () => {
    const longMsg = [
      { role: "user" as const, content: "x".repeat(3000), timestamp: 1000 },
    ];
    const result = buildTextPrompt(baseContext, longMsg);
    expect(result).toContain("[truncated");
  });
});

describe("buildRegionPrompt", () => {
  it("includes screenshot path when regionPath is set", () => {
    const ctx = { ...baseContext, regionPath: "/tmp/screenshot.png" };
    const result = buildRegionPrompt(ctx, []);
    expect(result).toContain("/tmp/screenshot.png");
  });

  it("includes note about no image support", () => {
    const ctx = { ...baseContext, regionPath: "/tmp/screenshot.png" };
    const result = buildRegionPrompt(ctx, []);
    expect(result).toContain("does not support image upload");
  });

  it("includes note even when regionPath is null", () => {
    const result = buildRegionPrompt(baseContext, []);
    expect(result).toContain("does not support image upload");
  });

  it("includes context header", () => {
    const result = buildRegionPrompt(baseContext, []);
    expect(result).toContain("App: com.apple.Terminal");
  });

  it("includes history messages", () => {
    const result = buildRegionPrompt(baseContext, baseMessages);
    expect(result).toContain("What is this?");
    expect(result).toContain("This is a file.");
  });
});
