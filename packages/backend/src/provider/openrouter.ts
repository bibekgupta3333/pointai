import type { ModelInfo, ProviderAdapter, ProviderHttpRequest } from "./index.js";

export const MODELS: ModelInfo[] = [
  { id: "openai/gpt-4o", label: "GPT-4o (OpenRouter)", contextWindow: 128000, supportsAgent: true },
  { id: "anthropic/claude-sonnet-4", label: "Claude Sonnet 4 (OpenRouter)", contextWindow: 200000, supportsAgent: true },
  { id: "google/gemini-2.0-flash", label: "Gemini 2.0 Flash (OpenRouter)", contextWindow: 1000000, supportsAgent: false },
];

export const OpenRouterProvider: ProviderAdapter = {
  id: "openrouter",
  label: "OpenRouter",
  kind: "httpApi",
  defaultModel: "openai/gpt-4o",
  availableModels: MODELS,
  supportsImages: true,
  supportsSession: true,
  supportsAgentMode: true,
  buildChatRequest(prompt: string, model: string, apiKey: string): ProviderHttpRequest {
    return {
      url: "https://openrouter.ai/api/v1/chat/completions",
      method: "POST",
      headers: [
        ["Authorization", `Bearer ${apiKey}`],
        ["Content-Type", "application/json"],
        ["HTTP-Referer", "https://pointer.panel"],
        ["X-Title", "Pointer"],
      ],
      body: {
        model,
        messages: [{ role: "user", content: prompt }],
        stream: true,
        max_tokens: 4096,
      },
      stream: true,
    };
  },
};
