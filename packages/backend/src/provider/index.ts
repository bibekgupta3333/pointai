import { execSync } from "child_process";
import { credentialStatus } from "../credentials.js";

export type ProviderKind = "cli" | "httpApi";
export type CredentialStatusType = "set" | "env" | "none";

export interface ModelInfo {
  id: string;
  label: string;
  contextWindow: number;
  supportsAgent: boolean;
}

export interface ProviderInfo {
  id: string;
  label: string;
  kind: ProviderKind;
  available: boolean;
  path: string;
  credentialStatus: CredentialStatusType;
  supportsImages: boolean;
  supportsSession: boolean;
  supportsAgent: boolean;
  models: ModelInfo[];
}

export interface ProviderHttpRequest {
  url: string;
  method: string;
  headers: [string, string][];
  body: Record<string, unknown>;
  stream: boolean;
}

export interface ProviderAdapter {
  id: string;
  label: string;
  kind: ProviderKind;
  defaultModel: string;
  availableModels: ModelInfo[];
  supportsImages: boolean;
  supportsSession: boolean;
  supportsAgentMode: boolean;
  buildCommand?(prompt: string): { command: string; args: string[] };
  buildChatRequest?(prompt: string, model: string, apiKey: string): ProviderHttpRequest;
}

export interface ActiveRequest {
  sessionId: string;
  controller: AbortController;
}

const activeState: { current: ActiveRequest | null } = { current: null };

export function cancelCurrentProvider(): void {
  if (activeState.current) {
    activeState.current.controller.abort();
    activeState.current = null;
  }
}

export function setActiveProvider(sessionId: string, controller: AbortController): void {
  cancelCurrentProvider();
  activeState.current = { sessionId, controller };
}

export function clearActiveProvider(): void {
  activeState.current = null;
}

export function getActiveSessionId(): string | null {
  return activeState.current?.sessionId ?? null;
}

function detectBinary(name: string): string | null {
  try {
    const output = execSync(`which ${name}`, { encoding: "utf-8", stdio: "pipe" }).trim();
    return output || null;
  } catch {
    return null;
  }
}

export const CLI_PROVIDER_IDS = ["opencode", "codex"] as const;
export const API_PROVIDER_IDS = ["chatgpt", "claude", "gemini", "openrouter"] as const;
export type CliProviderId = typeof CLI_PROVIDER_IDS[number];
export type ApiProviderId = typeof API_PROVIDER_IDS[number];
export type ProviderId = CliProviderId | ApiProviderId;

export interface CliProviderConfig {
  id: string;
  label: string;
  supportsImages: boolean;
  supportsSession: boolean;
  supportsAgent: boolean;
  models: ModelInfo[];
}

export interface ApiProviderConfig {
  id: string;
  label: string;
  supportsImages: boolean;
  supportsSession: boolean;
  supportsAgent: boolean;
  models: ModelInfo[];
}

export const CLI_PROVIDERS: CliProviderConfig[] = [
  { id: "opencode", label: "OpenCode", supportsImages: false, supportsSession: false, supportsAgent: false, models: [] },
  { id: "codex", label: "Codex CLI", supportsImages: false, supportsSession: false, supportsAgent: false, models: [] },
];

import { OpenCodeProvider } from "./opencode.js";
import { CodexProvider } from "./codex.js";
import { ChatGptProvider } from "./chatgpt.js";
import { ClaudeProvider } from "./claude.js";
import { GeminiProvider } from "./gemini.js";
import { OpenRouterProvider } from "./openrouter.js";

export const API_PROVIDERS: ApiProviderConfig[] = [
  { id: "chatgpt", label: "ChatGPT", supportsImages: true, supportsSession: true, supportsAgent: true, models: ChatGptProvider.availableModels },
  { id: "claude", label: "Claude", supportsImages: true, supportsSession: true, supportsAgent: true, models: ClaudeProvider.availableModels },
  { id: "gemini", label: "Gemini", supportsImages: true, supportsSession: false, supportsAgent: false, models: GeminiProvider.availableModels },
  { id: "openrouter", label: "OpenRouter", supportsImages: true, supportsSession: true, supportsAgent: true, models: OpenRouterProvider.availableModels },
];

export function detectProviders(): ProviderInfo[] {
  const providers: ProviderInfo[] = [];

  for (const cfg of CLI_PROVIDERS) {
    const path = detectBinary(cfg.id);
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "cli",
      available: path !== null,
      path: path ?? "",
      credentialStatus: "none",
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models,
    });
  }

  for (const cfg of API_PROVIDERS) {
    const status = undefined as any; // will be resolved async
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "httpApi",
      available: false,
      path: "",
      credentialStatus: "none",
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models,
    });
  }

  return providers;
}

export async function detectProvidersAsync(): Promise<ProviderInfo[]> {
  const providers: ProviderInfo[] = [];

  for (const cfg of CLI_PROVIDERS) {
    const path = detectBinary(cfg.id);
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "cli",
      available: path !== null,
      path: path ?? "",
      credentialStatus: "none",
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models,
    });
  }

  for (const cfg of API_PROVIDERS) {
    const status = await credentialStatus(cfg.id);
    providers.push({
      id: cfg.id,
      label: cfg.label,
      kind: "httpApi",
      available: status === "set" || status === "env",
      path: "",
      credentialStatus: status,
      supportsImages: cfg.supportsImages,
      supportsSession: cfg.supportsSession,
      supportsAgent: cfg.supportsAgent,
      models: cfg.models,
    });
  }

  return providers;
}

export function getAdapter(id: string): ProviderAdapter | null {
  switch (id) {
    case "opencode": return OpenCodeProvider;
    case "codex": return CodexProvider;
    case "chatgpt": return ChatGptProvider;
    case "claude": return ClaudeProvider;
    case "gemini": return GeminiProvider;
    case "openrouter": return OpenRouterProvider;
    default: return null;
  }
}

export function resolveModel(providerId: string, providerModels: Record<string, string>): string {
  const override = providerModels[providerId];
  if (override && override.length > 0) return override;
  const adapter = getAdapter(providerId);
  if (adapter) return adapter.defaultModel;
  return "unknown";
}
