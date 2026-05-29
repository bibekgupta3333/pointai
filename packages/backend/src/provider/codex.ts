import type { ProviderAdapter } from "./index.js";

export const CodexProvider: ProviderAdapter = {
  id: "codex",
  label: "Codex CLI",
  kind: "cli",
  defaultModel: "",
  availableModels: [],
  supportsImages: false,
  supportsSession: false,
  supportsAgentMode: false,
  buildCommand(prompt: string) {
    return {
      command: "codex",
      args: ["-p", prompt],
    };
  },
};
