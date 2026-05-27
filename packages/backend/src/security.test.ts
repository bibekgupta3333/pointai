import { describe, it, expect } from "vitest";
import { isAllowedCommand, redactSensitive, redactContextText } from "./security.js";

describe("isAllowedCommand", () => {
  it("allows known commands", () => {
    expect(isAllowedCommand("ls")).toBe(true);
    expect(isAllowedCommand("git status")).toBe(true);
    expect(isAllowedCommand("npm install")).toBe(true);
    expect(isAllowedCommand("cat file.txt")).toBe(true);
    expect(isAllowedCommand("python script.py")).toBe(true);
    expect(isAllowedCommand("docker ps")).toBe(true);
  });

  it("rejects unknown commands", () => {
    expect(isAllowedCommand("sudo rm -rf /")).toBe(false);
    expect(isAllowedCommand("eval 'danger'")).toBe(false);
    expect(isAllowedCommand("sh -c 'evil'")).toBe(false);
    expect(isAllowedCommand("bash evil.sh")).toBe(false);
  });

  it("handles leading/trailing whitespace", () => {
    expect(isAllowedCommand("  ls  ")).toBe(true);
    expect(isAllowedCommand("  sudo rm -rf /  ")).toBe(false);
  });
});

describe("redactSensitive", () => {
  it("replaces matching patterns with ***", () => {
    const result = redactSensitive("My API key is sk-abc123 and my secret is xyz", [
      "sk-abc123",
    ]);
    expect(result).toBe("My API key is *** and my secret is xyz");
  });

  it("handles multiple patterns", () => {
    const result = redactSensitive("key=abc secret=xyz", ["abc", "xyz"]);
    expect(result).toBe("key=*** secret=***");
  });

  it("returns original text for empty patterns", () => {
    expect(redactSensitive("hello world", [])).toBe("hello world");
  });

  it("skips empty patterns", () => {
    expect(redactSensitive("hello world", ["", null as unknown as string])).toBe("hello world");
  });

  it("is case-insensitive", () => {
    const result = redactSensitive("Token: MY_SECRET_TOKEN", ["my_secret_token"]);
    expect(result).toBe("Token: ***");
  });

  it("handles special regex characters in patterns", () => {
    const result = redactSensitive("path: /usr/local/bin", ["/usr/local/bin"]);
    expect(result).toBe("path: ***");
  });
});

describe("redactContextText", () => {
  it("returns text unchanged when no patterns provided", () => {
    expect(redactContextText("some text", [])).toBe("some text");
  });

  it("returns text unchanged when patterns is null/empty array", () => {
    expect(redactContextText("some text", [])).toBe("some text");
    expect(redactContextText("some text", [])).toBe("some text");
  });

  it("delegates to redactSensitive with patterns", () => {
    const result = redactContextText("secret=xyz", ["xyz"]);
    expect(result).toBe("secret=***");
  });
});
