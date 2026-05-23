import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

interface ProviderInfo {
  id: string;
  label: string;
  kind: "cli" | "httpApi";
  available: boolean;
  credentialStatus: "set" | "envVar" | "none";
  supportsAgent: boolean;
}

interface ProviderSelectorProps {
  currentProvider: string | null;
  onSelect: (providerId: string) => void;
}

export function ProviderSelector({ currentProvider, onSelect }: ProviderSelectorProps) {
  const [open, setOpen] = useState(false);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    invoke<ProviderInfo[]>("get_provider_status").then(setProviders).catch(() => {});
  }, [currentProvider]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const handle = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open]);

  const current = providers.find((p) => p.id === currentProvider);
  const dotClass = (p: ProviderInfo) => {
    if (!p.available) return "dot--unavail";
    if (p.credentialStatus === "none") return "dot--warn";
    return "dot--ok";
  };

  return (
    <div className="provider-selector" ref={ref}>
      <button className="provider-selector__trigger" onClick={() => setOpen(!open)} type="button">
        <span className={`provider-dot ${dotClass(current || providers[0] || { available: false, credentialStatus: "none" })}`} />
        <span className="provider-selector__label">{current?.label ?? "Select provider"}</span>
        <svg className={`provider-selector__chevron ${open ? "open" : ""}`} width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
          <path d="M2 4l3 3 3-3" />
        </svg>
      </button>

      {open && (
        <div className="provider-selector__menu">
          {providers.map((p) => (
            <button
              key={p.id}
              className={`provider-selector__item ${p.id === currentProvider ? "active" : ""}`}
              onClick={() => { onSelect(p.id); setOpen(false); }}
              type="button"
            >
              <span className={`provider-dot ${dotClass(p)}`} />
              <span className="provider-selector__item-label">{p.label}</span>
              {!p.available && p.credentialStatus === "none" ? (
                <span className="provider-selector__badge">Needs key</span>
              ) : p.credentialStatus === "envVar" ? (
                <span className="provider-selector__badge provider-selector__badge--env">Env</span>
              ) : p.supportsAgent ? (
                <span className="provider-selector__badge provider-selector__badge--agent">Agent</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
