import type { ModelInfo, ProviderAdapter, ProviderHttpRequest } from "./index.js";

export const MODELS: ModelInfo[] = [
  { id: "claude-sonnet-4-20250514", label: "Claude Sonnet 4", contextWindow: 200000, supportsAgent: true },
  { id: "claude-3-5-sonnet-20241022", label: "Claude 3.5 Sonnet", contextWindow: 200000, supportsAgent: true },
  { id: "claude-3-5-haiku-20241022", label: "Claude 3.5 Haiku", contextWindow: 200000, supportsAgent: true },
];

export const ClaudeProvider: ProviderAdapter = {
  id: "claude",
  label: "Claude",
  kind: "httpApi",
  defaultModel: "claude-sonnet-4-20250514",
  availableModels: MODELS,
  supportsImages: true,
  supportsSession: true,
  supportsAgentMode: true,
  buildChatRequest(prompt: string, model: string, apiKey: string): ProviderHttpRequest {
    return {
      url: "https://api.anthropic.com/v1/messages",
      method: "POST",
      headers: [
        ["x-api-key", apiKey],
        ["anthropic-version", "2023-06-01"],
        ["Content-Type", "application/json"],
      ],
      body: {
        model,
        max_tokens: 4096,
        messages: [{ role: "user", content: prompt }],
        stream: true,
      },
      stream: true,
    };
  },
};
