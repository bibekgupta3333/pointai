import type { ModelInfo, ProviderAdapter, ProviderHttpRequest } from "./index.js";

export const MODELS: ModelInfo[] = [
  { id: "gpt-4o", label: "GPT-4o", contextWindow: 128000, supportsAgent: true },
  { id: "gpt-4o-mini", label: "GPT-4o Mini", contextWindow: 128000, supportsAgent: true },
  { id: "gpt-4-turbo", label: "GPT-4 Turbo", contextWindow: 128000, supportsAgent: true },
  { id: "gpt-4", label: "GPT-4", contextWindow: 8192, supportsAgent: true },
  { id: "gpt-3.5-turbo", label: "GPT-3.5 Turbo", contextWindow: 16385, supportsAgent: true },
];

export const ChatGptProvider: ProviderAdapter = {
  id: "chatgpt",
  label: "ChatGPT",
  kind: "httpApi",
  defaultModel: "gpt-4o",
  availableModels: MODELS,
  supportsImages: true,
  supportsSession: true,
  supportsAgentMode: true,
  buildChatRequest(prompt: string, model: string, apiKey: string): ProviderHttpRequest {
    return {
      url: "https://api.openai.com/v1/chat/completions",
      method: "POST",
      headers: [
        ["Authorization", `Bearer ${apiKey}`],
        ["Content-Type", "application/json"],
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
