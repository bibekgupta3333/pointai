import { getAdapter, type CliProviderId } from "./index.js";
import { credentialStatus } from "../credentials.js";
import { AppError } from "../error.js";

const FAILOVER_CHAIN: Record<string, string[]> = {
  opencode: ["codex", "chatgpt", "claude"],
  codex: ["opencode", "chatgpt", "claude"],
  chatgpt: ["claude", "gemini"],
  claude: ["chatgpt", "gemini"],
  gemini: ["chatgpt", "claude"],
};

export function resolveProviderChain(
  primaryId: string
): string[] {
  const chain = FAILOVER_CHAIN[primaryId] ?? [];
  return [primaryId, ...chain];
}

export function resolveStartIndex(
  primaryId: string,
  attempted: string[]
): number {
  for (let i = 0; i < attempted.length; i++) {
    if (attempted[i] === primaryId) return i;
  }
  return 0;
}

export function hasFailover(providerId: string): boolean {
  return providerId in FAILOVER_CHAIN;
}

export function isAuthAppError(errorCode: string): boolean {
  switch (errorCode) {
    case "CREDENTIAL_INVALID":
    case "RATE_LIMITED":
      return false;
    case "PROVIDER_TIMEOUT":
    case "NETWORK_ERROR":
    case "API_ERROR":
      return true;
    default:
      return false;
  }
}

export async function resolveAvailableProvider(
  chain: string[]
): Promise<{ providerId: string; apiKey: string } | null> {
  for (const providerId of chain) {
    const adapter = getAdapter(providerId);
    if (!adapter) continue;

    if (adapter.kind === "cli") {
      return { providerId, apiKey: "" };
    }

    const status = await credentialStatus(providerId);
    if (status === "set" || status === "env") {
      const envKey = `${providerId.toUpperCase()}_API_KEY`;
      let apiKey = process.env[envKey] ?? "";
      if (!apiKey) {
        try {
          const keytar = await import("keytar");
          apiKey = (await keytar.getPassword("pointer-panel", providerId)) ?? "";
        } catch { /* no keytar */ }
      }
      if (apiKey) {
        return { providerId, apiKey };
      }
    }
  }
  return null;
}
