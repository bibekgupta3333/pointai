import { useCallback, useRef, useState } from "react";
import type { ElectronAPI } from "../../electron-api";
import { ProviderSelector } from "./ProviderSelector";
import { ModelPicker } from "./ModelPicker";
import { ApiKeyInput } from "./ApiKeyInput";

interface HeaderProps {
  provider: string | null;
  status: string;
  onReset?: () => void;
  onProviderChange?: (providerId: string) => void;
}

function TrafficDot({ onClick, color, icon, label }: {
  onClick: () => void;
  color: string;
  icon: string;
  label: string;
}) {
  return (
    <button
      className="traffic-light"
      onClick={onClick}
      title={label}
      type="button"
      aria-label={label}
      style={{
        background: color,
        width: 12, height: 12, borderRadius: "50%",
        border: "0.5px solid rgba(0,0,0,0.1)",
        cursor: "pointer", padding: 0,
        display: "flex", alignItems: "center", justifyContent: "center",
      }}
    >
      <svg className="traffic-icon" width="6" height="6" viewBox="0 0 6 6" fill="none">
        <path d={icon} stroke="rgba(0,0,0,0.5)" strokeWidth="0.7" strokeLinecap="round" />
      </svg>
    </button>
  );
}

export function Header({ provider, status, onReset, onProviderChange }: HeaderProps) {
  const [showSettings, setShowSettings] = useState(false);
  const api = window.electronAPI!;

  const handleProviderSelect = useCallback((providerId: string) => {
    api.setProvider(providerId).catch(() => {});
    onProviderChange?.(providerId);
  }, [api, onProviderChange]);

  return (
    <div className="chat-header">
      <div className="chat-header__traffic">
        <TrafficDot onClick={() => api.closeWindow()} color="rgba(255,95,87,0.9)" icon="M1.5 1.5l3 3M4.5 1.5l-3 3" label="Close" />
        <TrafficDot onClick={() => api.minimizeWindow()} color="rgba(255,189,46,0.9)" icon="M1 3h4" label="Minimize" />
        <TrafficDot onClick={() => api.toggleMaximize()} color="rgba(39,201,63,0.9)" icon="M1 1h4v4H1z" label="Zoom" />
      </div>
      <div className="chat-header__brand">Pointer</div>
      <div className="chat-header__right">
        <ProviderSelector currentProvider={provider} onSelect={handleProviderSelect} />
        <button className="chat-header__btn" onClick={() => setShowSettings(!showSettings)} title="Provider settings" type="button">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
          </svg>
        </button>
        {onReset && status !== "idle" ? (
          <button className="chat-header__btn" onClick={onReset} title="New chat" type="button">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
        ) : null}
      </div>

      {showSettings && (
        <div className="settings-overlay" onClick={() => setShowSettings(false)}>
          <div className="settings-panel" onClick={(e) => e.stopPropagation()}>
            <div className="settings-panel__header">
              <button className="settings-panel__close" onClick={() => setShowSettings(false)} type="button">← Back</button>
              <h2 className="settings-panel__title">Provider Settings</h2>
            </div>
            <div className="settings-panel__body">
              <div className="settings-provider">
                <div className="settings-provider__header">
                  <span className="settings-provider__name">{provider ?? "No provider"}</span>
                </div>
                {provider ? <ModelPicker providerId={provider} /> : null}
                {provider ? <ApiKeyInput providerId={provider} /> : null}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
