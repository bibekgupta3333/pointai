import { invoke } from "@tauri-apps/api/core";
import { useProviderHealth, type ProviderHealth } from "../hooks/useProviderHealth";

export function ProviderHealthBanner() {
  const { unhealthy } = useProviderHealth();

  if (unhealthy.length === 0) return null;

  const critical = unhealthy.filter(
    (h: ProviderHealth) => h.status === "missing" || h.status === "corrupt",
  );
  const warnings = unhealthy.filter(
    (h: ProviderHealth) => h.status === "formatInvalid",
  );

  const severity = critical.length > 0 ? "critical" : "warning";

  return (
    <div
      className={`provider-health-banner provider-health-banner--${severity}`}
      role="alert"
    >
      <div className="provider-health-banner__content">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        <span>
          {critical.length > 0
            ? `${critical.map((h: ProviderHealth) => h.label).join(", ")} API key ${critical.length === 1 ? "is" : "are"} missing or corrupt`
            : `Provider key format issues detected`}
        </span>
      </div>
      <div className="provider-health-banner__actions">
        <button
          className="provider-health-banner__btn"
          onClick={() => {
            invoke("open_system_settings");
          }}
        >
          Fix in Settings
        </button>
      </div>
    </div>
  );
}
