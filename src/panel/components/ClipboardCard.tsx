import { useCallback } from "react";

interface Props {
  text: string;
  timestamp: number;
  truncated: boolean;
  onDismiss: () => void;
}

export function ClipboardCard({ text, timestamp, truncated, onDismiss }: Props) {
  const ago = Math.floor((Date.now() - timestamp) / 1000);
  const label = ago < 60 ? `${ago}s ago` : `${Math.floor(ago / 60)}m ago`;

  const handleDismiss = useCallback(() => {
    onDismiss();
  }, [onDismiss]);

  return (
    <div className="clipboard-card" data-testid="clipboard-card">
      <div className="clipboard-card-header">
        <span>Clipboard context</span>
        <span className="clipboard-card-time">{label}</span>
      </div>
      <p className="clipboard-card-text">{text}</p>
      {truncated && <span className="clipboard-card-truncated">(truncated)</span>}
      <button
        className="clipboard-card-dismiss"
        onClick={handleDismiss}
        aria-label="Dismiss clipboard"
      >
        Dismiss
      </button>
    </div>
  );
}
