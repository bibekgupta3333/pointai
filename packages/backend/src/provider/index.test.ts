import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("child_process", () => ({
  execSync: vi.fn(),
}));

import { execSync } from "child_process";
import {
  detectProviders,
  detectProvidersAsync,
  getAdapter,
  resolveModel,
  cancelCurrentProvider,
  setActiveProvider,
  clearActiveProvider,
  getActiveSessionId,
  CLI_PROVIDERS,
  API_PROVIDERS,
} from "./index.js";

vi.mock("../credentials.js", () => ({
  credentialStatus: vi.fn(),
}));

import { credentialStatus } from "../credentials.js";

describe("provider/index", () => {
  beforeEach(() => {
    vi.mocked(execSync).mockReset();
    vi.mocked(credentialStatus).mockReset();
  });

  describe("CLI_PROVIDERS", () => {
    it("includes opencode and codex", () => {
      const ids = CLI_PROVIDERS.map((p) => p.id);
      expect(ids).toContain("opencode");
      expect(ids).toContain("codex");
    });
  });

  describe("API_PROVIDERS", () => {
    it("includes chatgpt, claude, gemini, openrouter", () => {
      const ids = API_PROVIDERS.map((p) => p.id);
      expect(ids).toEqual(["chatgpt", "claude", "gemini", "openrouter"]);
    });

    it("each provider has a label", () => {
      for (const p of API_PROVIDERS) {
        expect(p.label).toBeTruthy();
      }
    });
  });

  describe("detectProviders", () => {
    it("returns CLI providers with path when binary found", () => {
      vi.mocked(execSync).mockReturnValue("/usr/local/bin/opencode");
      const result = detectProviders();
      const opencode = result.find((p) => p.id === "opencode");
      expect(opencode).toBeDefined();
      expect(opencode!.available).toBe(true);
      expect(opencode!.path).toBe("/usr/local/bin/opencode");
      expect(opencode!.kind).toBe("cli");
    });

    it("returns CLI providers with available=false when binary not found", () => {
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error("not found");
      });
      const result = detectProviders();
      const opencode = result.find((p) => p.id === "opencode");
      expect(opencode).toBeDefined();
      expect(opencode!.available).toBe(false);
      expect(opencode!.path).toBe("");
    });

    it("returns API providers with credentialStatus none", () => {
      const result = detectProviders();
      const claude = result.find((p) => p.id === "claude");
      expect(claude).toBeDefined();
      expect(claude!.kind).toBe("httpApi");
      expect(claude!.available).toBe(false);
    });

    it("returns all providers", () => {
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error("not found");
      });
      const result = detectProviders();
      expect(result).toHaveLength(CLI_PROVIDERS.length + API_PROVIDERS.length);
    });
  });

  describe("detectProvidersAsync", () => {
    it("returns API providers with available=true when credential is set", async () => {
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error("not found");
      });
      vi.mocked(credentialStatus).mockResolvedValue("set");
      const result = await detectProvidersAsync();
      const claude = result.find((p) => p.id === "claude");
      expect(claude!.available).toBe(true);
      expect(claude!.credentialStatus).toBe("set");
    });

    it("returns API providers with available=false when no credential", async () => {
      vi.mocked(execSync).mockImplementation(() => {
        throw new Error("not found");
      });
      vi.mocked(credentialStatus).mockResolvedValue("none");
      const result = await detectProvidersAsync();
      const openrouter = result.find((p) => p.id === "openrouter");
      expect(openrouter!.available).toBe(false);
      expect(openrouter!.credentialStatus).toBe("none");
    });
  });

  describe("getAdapter", () => {
    it("returns adapter for opencode", () => {
      const adapter = getAdapter("opencode");
      expect(adapter).not.toBeNull();
      expect(adapter!.id).toBe("opencode");
      expect(adapter!.kind).toBe("cli");
    });

    it("returns adapter for codex", () => {
      const adapter = getAdapter("codex");
      expect(adapter).not.toBeNull();
      expect(adapter!.id).toBe("codex");
    });

    it("returns adapter for chatgpt", () => {
      const adapter = getAdapter("chatgpt");
      expect(adapter).not.toBeNull();
      expect(adapter!.id).toBe("chatgpt");
    });

    it("returns adapter for claude", () => {
      const adapter = getAdapter("claude");
      expect(adapter).not.toBeNull();
      expect(adapter!.id).toBe("claude");
    });

    it("returns adapter for gemini", () => {
      const adapter = getAdapter("gemini");
      expect(adapter).not.toBeNull();
      expect(adapter!.id).toBe("gemini");
    });

    it("returns adapter for openrouter", () => {
      const adapter = getAdapter("openrouter");
      expect(adapter).not.toBeNull();
      expect(adapter!.id).toBe("openrouter");
    });

    it("returns null for unknown provider", () => {
      expect(getAdapter("unknown")).toBeNull();
    });

    it("CLI adapters have buildCommand method", () => {
      const adapter = getAdapter("opencode");
      expect(adapter!.buildCommand).toBeDefined();
      const cmd = adapter!.buildCommand!("hello");
      expect(cmd.command).toBe("opencode");
      expect(cmd.args).toContain("hello");
    });

    it("API adapters have buildChatRequest method", () => {
      const adapter = getAdapter("claude");
      expect(adapter!.buildChatRequest).toBeDefined();
      const req = adapter!.buildChatRequest!("hello", "claude-3-opus", "sk-test");
      expect(req.url).toBeTruthy();
      expect(req.method).toBe("POST");
      expect(req.stream).toBe(true);
    });
  });

  describe("resolveModel", () => {
    it("uses override when provided", () => {
      const model = resolveModel("claude", { claude: "claude-3-haiku" });
      expect(model).toBe("claude-3-haiku");
    });

    it("uses default model when no override", () => {
      const model = resolveModel("claude", {});
      expect(model).toBeTruthy();
      expect(typeof model).toBe("string");
    });

    it("returns unknown for unknown provider", () => {
      const model = resolveModel("unknown", {});
      expect(model).toBe("unknown");
    });

    it("ignores empty override", () => {
      const model = resolveModel("claude", { claude: "" });
      expect(model).not.toBe("");
    });
  });

  describe("active request management", () => {
    it("getActiveSessionId returns null initially", () => {
      expect(getActiveSessionId()).toBeNull();
    });

    it("setActiveProvider sets the active session", () => {
      setActiveProvider("ses_123", new AbortController());
      expect(getActiveSessionId()).toBe("ses_123");
    });

    it("clearActiveProvider clears the active session", () => {
      setActiveProvider("ses_123", new AbortController());
      clearActiveProvider();
      expect(getActiveSessionId()).toBeNull();
    });

    it("cancelCurrentProvider aborts and clears", () => {
      const controller = new AbortController();
      const abortSpy = vi.spyOn(controller, "abort");
      setActiveProvider("ses_123", controller);
      cancelCurrentProvider();
      expect(abortSpy).toHaveBeenCalled();
      expect(getActiveSessionId()).toBeNull();
    });

    it("setActiveProvider cancels previous request", () => {
      const ctrl1 = new AbortController();
      const spy1 = vi.spyOn(ctrl1, "abort");
      setActiveProvider("ses_1", ctrl1);
      setActiveProvider("ses_2", new AbortController());
      expect(spy1).toHaveBeenCalled();
      expect(getActiveSessionId()).toBe("ses_2");
    });
  });
});
