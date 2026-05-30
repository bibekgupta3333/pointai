import { credentialStatus } from "../credentials.js";
import { getAdapter } from "./index.js";

export interface ProviderHealth {
  healthy: boolean;
  pingMs: number;
  error?: string;
}

export async function probeProviderHealth(providerId: string): Promise<ProviderHealth> {
  const start = Date.now();
  try {
    const adapter = getAdapter(providerId);
    if (!adapter) {
      return { healthy: false, pingMs: 0, error: "Unknown provider" };
    }

    // CLI providers: check if binary exists on PATH (no credentials needed)
    if (adapter.kind === "cli") {
      const { execSync } = await import("child_process");
      try {
        execSync(`which ${adapter.id}`, { stdio: "ignore" });
        return { healthy: true, pingMs: Date.now() - start };
      } catch {
        return { healthy: false, pingMs: 0, error: "CLI binary not found" };
      }
    }

    // API providers: check credentials first
    const status = await credentialStatus(providerId);
    if (status === "none") {
      return { healthy: false, pingMs: 0, error: "No credentials configured" };
    }

    const pingMs = Date.now() - start;
    return { healthy: true, pingMs };
  } catch (err: unknown) {
    return { healthy: false, pingMs: Date.now() - start, error: String(err) };
  }
}

export async function pingProvider(providerId: string): Promise<boolean> {
  const health = await probeProviderHealth(providerId);
  return health.healthy;
}
