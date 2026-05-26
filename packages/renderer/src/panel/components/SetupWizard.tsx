import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

const PERMISSIONS = [
  {
    id: "accessibility",
    icon: "🔲",
    title: "Accessibility",
    desc: "Read and edit text in any application",
    hint: "System Settings → Privacy & Security → Accessibility",
  },
  {
    id: "input-monitoring",
    icon: "🖱",
    title: "Input Monitoring",
    desc: "Detect text selection and mouse events",
    hint: "System Settings → Privacy & Security → Input Monitoring",
  },
];

export function SetupWizard() {
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    console.log("[pointer] SetupWizard: mounted");
  }, []);

  const checkPermissions = useCallback(async () => {
    setChecking(true);
    try {
      const trusted = await invoke<boolean>("check_accessibility_trusted");
      console.log("[pointer] SetupWizard: check -> trusted=" + trusted);
      const g = new Set<string>();
      if (trusted) {
        g.add("accessibility");
        g.add("input-monitoring");
      }
      setGranted(g);
    } catch (e) { console.error("[pointer] SetupWizard: check failed", e); }
    setChecking(false);
  }, []);

  useEffect(() => {
    const interval = setInterval(checkPermissions, 2000);
    const timer = setTimeout(checkPermissions, 100);
    return () => { clearInterval(interval); clearTimeout(timer); };
  }, [checkPermissions]);

  const handleOpenSettings = useCallback(() => {
    console.log("[pointer] SetupWizard: opening system settings");
    invoke("open_system_settings", { pane: "security" }).catch((e) => console.error("[pointer] SetupWizard: open settings failed", e));
  }, []);

  const handleContinue = useCallback(async () => {
    try {
      await invoke("start_accessibility_monitoring");
    } catch { /* monitoring may already be running */ }
    const win = getCurrentWindow();
    win.close().catch(() => {});
  }, []);

  const handleSkip = useCallback(async () => {
    const win = getCurrentWindow();
    win.close().catch(() => {});
  }, []);

  return (
    <div className="setup-wizard">
      <div className="setup-wizard__content">
        <div className="setup-wizard__header">
          <h1 className="setup-wizard__title">Welcome to Pointer</h1>
          <p className="setup-wizard__subtitle">
            Pointer works across all your apps. Grant these permissions to enable full functionality.
          </p>
        </div>

        <div className="setup-wizard__cards">
          {PERMISSIONS.map((perm) => (
            <div
              key={perm.id}
              className={`setup-card ${granted.has(perm.id) ? "setup-card--granted" : ""}`}
            >
              <div className="setup-card__icon">{perm.icon}</div>
              <div className="setup-card__body">
                <h3 className="setup-card__title">{perm.title}</h3>
                <p className="setup-card__desc">{perm.desc}</p>
                <p className="setup-card__hint">{perm.hint}</p>
              </div>
              <div className="setup-card__status">
                {granted.has(perm.id) ? (
                  <span className="setup-card__check">✓</span>
                ) : (
                  <button className="setup-card__btn" onClick={handleOpenSettings} type="button">Grant</button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="setup-wizard__actions">
          <button className="setup-wizard__continue" onClick={handleContinue} disabled={checking} type="button">
            {checking ? "Checking..." : "Continue"}
          </button>
          <button className="setup-wizard__skip" onClick={handleSkip} type="button">Skip</button>
        </div>

        <p className="setup-wizard__footnote">
          You can change these later in System Settings. Pointer never stores your data.
        </p>
      </div>
    </div>
  );
}
