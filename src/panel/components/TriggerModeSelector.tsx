import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type TriggerMode = "hotkey" | "mouseWiggle" | "rightClickHold" | "any";

interface SettingsData {
  triggerMode: TriggerMode;
  wiggleSensitivity: number;
  rightClickDelayMs: number;
}

const TRIGGER_OPTIONS: { value: TriggerMode; label: string; desc: string }[] = [
  { value: "hotkey", label: "Hotkey Only", desc: "Ctrl+Shift+Space" },
  { value: "mouseWiggle", label: "Mouse Wiggle", desc: "Shake to activate" },
  { value: "rightClickHold", label: "Right-Click Hold", desc: "Hold right-click" },
  { value: "any", label: "Any", desc: "Wiggle or right-click hold" },
];

export function TriggerModeSelector() {
  const [settings, setSettings] = useState<SettingsData | null>(null);

  useEffect(() => {
    invoke<SettingsData>("get_settings")
      .then((s) => setSettings(s))
      .catch(() => {});
  }, []);

  const update = useCallback((partial: Partial<SettingsData>) => {
    if (!settings) return;
    const merged = { ...settings, ...partial };
    setSettings(merged);
    invoke("update_settings", {
      triggerMode: partial.triggerMode !== undefined ? partial.triggerMode : null,
      wiggleSensitivity: partial.wiggleSensitivity !== undefined ? partial.wiggleSensitivity : null,
      rightClickDelayMs: partial.rightClickDelayMs !== undefined ? partial.rightClickDelayMs : null,
    }).catch(() => {
      setSettings(settings);
    });
  }, [settings]);

  if (!settings) return null;

  return (
    <div className="trigger-mode-selector">
      <label className="trigger-mode-selector__label">Activation</label>
      <div className="trigger-mode-selector__options">
        {TRIGGER_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            className={`trigger-mode-selector__option${settings.triggerMode === opt.value ? " trigger-mode-selector__option--active" : ""}`}
            onClick={() => update({ triggerMode: opt.value })}
            type="button"
          >
            <span className="trigger-mode-selector__option-label">{opt.label}</span>
            <span className="trigger-mode-selector__option-desc">{opt.desc}</span>
          </button>
        ))}
      </div>

      {settings.triggerMode === "mouseWiggle" || settings.triggerMode === "any" ? (
        <div className="trigger-mode-selector__field">
          <label className="trigger-mode-selector__field-label">Wiggle sensitivity</label>
          <input
            className="trigger-mode-selector__input"
            type="number"
            min={1}
            max={10}
            value={settings.wiggleSensitivity}
            onChange={(e) => update({ wiggleSensitivity: Math.max(1, Math.min(10, parseInt(e.target.value) || 3)) })}
          />
        </div>
      ) : null}

      {settings.triggerMode === "rightClickHold" || settings.triggerMode === "any" ? (
        <div className="trigger-mode-selector__field">
          <label className="trigger-mode-selector__field-label">Right-click hold (ms)</label>
          <input
            className="trigger-mode-selector__input"
            type="number"
            min={100}
            max={2000}
            step={50}
            value={settings.rightClickDelayMs}
            onChange={(e) => update({ rightClickDelayMs: Math.max(100, Math.min(2000, parseInt(e.target.value) || 250)) })}
          />
        </div>
      ) : null}
    </div>
  );
}
