import { describe, it, expect } from "vitest";
import { computeSuggestions } from "./classifier.js";
import type { SuggestionRequest } from "./classifier.js";

const SCREEN = { width: 1920, height: 1080 };

function makeRequest(overrides: Partial<SuggestionRequest> = {}): SuggestionRequest {
  return {
    pid: 12345,
    selectedText: "hello world",
    appName: "com.apple.Terminal",
    selectionBounds: { x: 100, y: 200, width: 50, height: 20 },
    ...overrides,
  };
}

describe("computeSuggestions", () => {
  it("returns empty suggestions for empty text", () => {
    const result = computeSuggestions(makeRequest({ selectedText: "" }), SCREEN);
    expect(result.suggestions).toEqual([]);
    expect(result.selectedText).toBe("");
  });

  it("returns error suggestions for stack traces", () => {
    const req = makeRequest({
      selectedText: "Error: Cannot find module 'xyz'\n    at Module.require (internal/modules/cjs/loader.js:1021:19)",
    });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Fix this error")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Explain this error")).toBe(true);
  });

  it("returns key suggestion for API key patterns", () => {
    const req = makeRequest({ selectedText: "sk-abc123def456ghi789jkl012mno345pqr678stu901vwx" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Regenerate this key")).toBe(true);
  });

  it("returns URL suggestions for URLs", () => {
    const req = makeRequest({ selectedText: "Check out https://example.com/page" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Open in browser")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Summarize link")).toBe(true);
  });

  it("returns code suggestions for code blocks", () => {
    const req = makeRequest({ selectedText: "```\nfunction hello() {\n  return 'world';\n}\n```" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Refactor this code")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Explain this code")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Add tests")).toBe(true);
  });

  it("returns code suggestions for code-like text with braces", () => {
    const req = makeRequest({ selectedText: "if (x) { return y; }" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Refactor this code")).toBe(true);
  });

  it("returns code suggestions for function keyword", () => {
    const req = makeRequest({ selectedText: "function add(a, b) { return a + b; }" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Refactor this code")).toBe(true);
  });

  it("returns code suggestions for class keyword", () => {
    const req = makeRequest({ selectedText: "class Foo {}" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Refactor this code")).toBe(true);
  });

  it("returns log analysis suggestion for stack traces", () => {
    const req = makeRequest({
      selectedText: "TypeError: Cannot read property 'x' of undefined\n    at Object.<anonymous> (/app/index.js:1:1)",
    });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Analyze this log")).toBe(true);
  });

  it("returns email suggestions for email addresses", () => {
    const req = makeRequest({ selectedText: "Contact me at user@example.com" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Send email")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Explain this email")).toBe(true);
  });

  it("returns tech jargon explanation", () => {
    const req = makeRequest({ selectedText: "The REST API uses JSON over HTTPS" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Explain this term")).toBe(true);
  });

  it("returns default suggestions when nothing matches", () => {
    const req = makeRequest({ selectedText: "I like cats" });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.some((s) => s.label === "Summarize")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Explain")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Translate")).toBe(true);
    expect(result.suggestions.some((s) => s.label === "Improve writing")).toBe(true);
  });

  it("limits suggestions to 5", () => {
    const req = makeRequest({
      selectedText: "Error: TypeError: Cannot read property of undefined\n  at foo (bar.js:1:1)\n  https://example.com\n  user@example.com\n  function test() {}",
    });
    const result = computeSuggestions(req, SCREEN);
    expect(result.suggestions.length).toBeLessThanOrEqual(5);
  });

  it("truncates selectedText to 200 chars", () => {
    const req = makeRequest({ selectedText: "x".repeat(500) });
    const result = computeSuggestions(req, SCREEN);
    expect(result.selectedText.length).toBeLessThanOrEqual(203);
    expect(result.selectedText.endsWith("...")).toBe(true);
  });

  it("bounds popup position to screen", () => {
    const req = makeRequest({
      selectedText: "hello",
      selectionBounds: { x: 1900, y: 1000, width: 100, height: 50 },
    });
    const result = computeSuggestions(req, SCREEN);
    expect(result.popupX).toBeGreaterThanOrEqual(0);
    expect(result.popupX + 320).toBeLessThanOrEqual(SCREEN.width);
    expect(result.popupY).toBeGreaterThanOrEqual(0);
    expect(result.popupY + 200).toBeLessThanOrEqual(SCREEN.height);
  });
});
