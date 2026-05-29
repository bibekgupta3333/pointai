import { useCallback, useEffect, useState } from "react";

interface AccessibilityDialogProps {
  onClose: () => void;
}

export function AccessibilityDialog({ onClose }: AccessibilityDialogProps) {
  const api = window.electronAPI!;
  const [granted, setGranted] = useState(false);

  useEffect(() => {
    const check = setInterval(async () => {
      try {
        const trusted = await api.checkAccessibilityTrusted();
        if (trusted) {
          setGranted(true);
          clearInterval(check);
          setTimeout(onClose, 500);
        }
      } catch {}
    }, 1000);
    return () => clearInterval(check);
  }, [api, onClose]);

  const handleOpenSettings = useCallback(() => {
    api.openSystemSettings("accessibility").catch(() => {});
  }, [api]);

  const handleDeny = useCallback(() => {
    onClose();
  }, [onClose]);

  return (
    <div className="suggestion-overlay" onClick={handleDeny}>
      <div className="accessibility-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="accessibility-dialog__icon">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#007aff" strokeWidth="1.5" strokeLinecap="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>

        <h2 className="accessibility-dialog__title">Accessibility Access</h2>

        {granted ? (
          <p className="accessibility-dialog__granted">✓ Permission granted</p>
        ) : (
          <>
            <p className="accessibility-dialog__message">
              "Pointer" would like to control this computer using accessibility features.
            </p>
            <p className="accessibility-dialog__hint">
              Grant access to this application in Privacy &amp; Security settings, located in System Settings.
            </p>
            <div className="accessibility-dialog__actions">
              <button className="accessibility-dialog__btn accessibility-dialog__btn--primary" onClick={handleOpenSettings} type="button">
                Open System Settings
              </button>
              <button className="accessibility-dialog__btn" onClick={handleDeny} type="button">
                Deny
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
