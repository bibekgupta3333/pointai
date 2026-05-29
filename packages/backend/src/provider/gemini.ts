import type { ModelInfo, ProviderAdapter, ProviderHttpRequest } from "./index.js";

export const MODELS: ModelInfo[] = [
  { id: "gemini-2.0-flash", label: "Gemini 2.0 Flash", contextWindow: 1000000, supportsAgent: false },
  { id: "gemini-1.5-pro", label: "Gemini 1.5 Pro", contextWindow: 2000000, supportsAgent: false },
  { id: "gemini-1.5-flash", label: "Gemini 1.5 Flash", contextWindow: 1000000, supportsAgent: false },
];

export const GeminiProvider: ProviderAdapter = {
  id: "gemini",
  label: "Gemini",
  kind: "httpApi",
  defaultModel: "gemini-2.0-flash",
  availableModels: MODELS,
  supportsImages: true,
  supportsSession: false,
  supportsAgentMode: false,
  buildChatRequest(prompt: string, model: string, apiKey: string): ProviderHttpRequest {
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${apiKey}`,
      method: "POST",
      headers: [
        ["Content-Type", "application/json"],
      ],
      body: {
        contents: [
          { parts: [{ text: prompt }] },
        ],
      },
      stream: true,
    };
  },
};
