import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../credentials.js", () => ({
  credentialStatus: vi.fn(),
}));

import { credentialStatus } from "../credentials.js";
import {
  resolveProviderChain,
  resolveStartIndex,
  hasFailover,
  isAuthAppError,
  resolveAvailableProvider,
} from "./router.js";

describe("resolveProviderChain", () => {
  it("returns primary followed by failover chain for opencode", () => {
    const chain = resolveProviderChain("opencode");
    expect(chain[0]).toBe("opencode");
    expect(chain).toContain("codex");
    expect(chain).toContain("chatgpt");
    expect(chain).toContain("claude");
  });

  it("returns primary followed by failover chain for chatgpt", () => {
    const chain = resolveProviderChain("chatgpt");
    expect(chain[0]).toBe("chatgpt");
    expect(chain).toContain("claude");
    expect(chain).toContain("gemini");
  });

  it("returns only primary for unknown provider", () => {
    const chain = resolveProviderChain("unknown");
    expect(chain).toEqual(["unknown"]);
  });
});

describe("hasFailover", () => {
  it("returns true for known providers", () => {
    expect(hasFailover("opencode")).toBe(true);
    expect(hasFailover("claude")).toBe(true);
  });

  it("returns false for unknown providers", () => {
    expect(hasFailover("unknown")).toBe(false);
  });
});

describe("resolveStartIndex", () => {
  it("returns index of primary in attempted list", () => {
    expect(resolveStartIndex("gemini", ["chatgpt", "gemini", "openrouter"])).toBe(1);
  });

  it("returns 0 when primary not in attempted list", () => {
    expect(resolveStartIndex("gemini", ["chatgpt", "claude"])).toBe(0);
  });
});

describe("isAuthAppError", () => {
  it("returns false for credential or rate limit errors", () => {
    expect(isAuthAppError("CREDENTIAL_INVALID")).toBe(false);
    expect(isAuthAppError("RATE_LIMITED")).toBe(false);
  });

  it("returns true for network or API errors", () => {
    expect(isAuthAppError("PROVIDER_TIMEOUT")).toBe(true);
    expect(isAuthAppError("NETWORK_ERROR")).toBe(true);
    expect(isAuthAppError("API_ERROR")).toBe(true);
  });

  it("returns false for unknown error codes", () => {
    expect(isAuthAppError("UNKNOWN")).toBe(false);
  });
});

describe("resolveAvailableProvider", () => {
  beforeEach(() => {
    vi.mocked(credentialStatus).mockReset();
  });

  it("returns first CLI provider without API key", async () => {
    const result = await resolveAvailableProvider(["opencode", "chatgpt"]);
    expect(result).not.toBeNull();
    expect(result!.providerId).toBe("opencode");
    expect(result!.apiKey).toBe("");
  });

  it("returns first API provider with credential set", async () => {
    vi.mocked(credentialStatus).mockResolvedValue("set");
    const oldKey = process.env.CLAUDE_API_KEY;
    process.env.CLAUDE_API_KEY = "sk-test-key-set";
    const result = await resolveAvailableProvider(["claude", "gemini"]);
    if (oldKey === undefined) delete process.env.CLAUDE_API_KEY;
    else process.env.CLAUDE_API_KEY = oldKey;
    expect(result).not.toBeNull();
    expect(result!.providerId).toBe("claude");
  });

  it("skips providers without credentials", async () => {
    vi.mocked(credentialStatus).mockResolvedValue("none");
    const result = await resolveAvailableProvider(["claude", "opencode"]);
    expect(result).not.toBeNull();
    expect(result!.providerId).toBe("opencode");
  });

  it("returns null when no provider is available", async () => {
    vi.mocked(credentialStatus).mockResolvedValue("none");
    const result = await resolveAvailableProvider(["claude", "chatgpt"]);
    expect(result).toBeNull();
  });

  it("uses environment variable for API key", async () => {
    vi.mocked(credentialStatus).mockResolvedValue("env");
    const oldKey = process.env.CLAUDE_API_KEY;
    process.env.CLAUDE_API_KEY = "sk-env-test-key";
    const result = await resolveAvailableProvider(["claude"]);
    expect(result).not.toBeNull();
    expect(result!.apiKey).toBe("sk-env-test-key");
    if (oldKey === undefined) delete process.env.CLAUDE_API_KEY;
    else process.env.CLAUDE_API_KEY = oldKey;
  });
});
