import type { ProviderAdapter } from "./index.js";

export const OpenCodeProvider: ProviderAdapter = {
  id: "opencode",
  label: "OpenCode",
  kind: "cli",
  defaultModel: "",
  availableModels: [],
  supportsImages: false,
  supportsSession: false,
  supportsAgentMode: false,
  buildCommand(prompt: string) {
    return {
      command: "opencode",
      args: ["run", prompt],
    };
  },
};
