import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

export type HealthStatus = "ok" | "missing" | "formatInvalid" | "corrupt";

export interface ProviderHealth {
  providerId: string;
  status: HealthStatus;
  label: string;
}

export function useProviderHealth() {
  const [health, setHealth] = useState<ProviderHealth[] | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function fetchHealth() {
      try {
        const result = await invoke<ProviderHealth[]>("get_provider_health");
        if (!cancelled) setHealth(result);
      } catch {
        // settings window might not support this command
      }
    }

    fetchHealth();

    return () => {
      cancelled = true;
    };
  }, []);

  const unhealthy = (health ?? []).filter(
    (h: ProviderHealth) => h.status !== "ok",
  );

  return { health, unhealthy };
}
