import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

type Theme = "dark" | "light" | "system";

const OPTIONS: { value: Theme; label: string }[] = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "System" },
];

export function ThemeSelector() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    invoke<{ theme: Theme }>("get_settings")
      .then((s) => setTheme(s.theme))
      .catch(() => {});
  }, []);

  const handleChange = useCallback((t: Theme) => {
    setTheme(t);
    invoke("update_settings", { theme: t, triggerMode: null, wiggleSensitivity: null, rightClickDelayMs: null })
      .catch(() => {});
  }, []);

  if (!theme) return null;

  return (
    <div className="theme-selector">
      <label className="theme-selector__label">Theme</label>
      <div className="theme-selector__options">
        {OPTIONS.map((opt) => (
          <button
            key={opt.value}
            className={`theme-selector__option${theme === opt.value ? " theme-selector__option--active" : ""}`}
            onClick={() => handleChange(opt.value)}
            type="button"
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}
