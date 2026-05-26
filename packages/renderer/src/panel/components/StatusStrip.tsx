import type { SessionStatus } from "../state";

interface StatusStripProps {
  status: SessionStatus;
  statusText: string;
}

export function StatusStrip({ status, statusText }: StatusStripProps) {
  return (
    <div className="chat-status" role="status" aria-live="polite">
      <span className={`chat-status__dot chat-status__dot--${status}`} />
      <span className="chat-status__label">{statusText}</span>
    </div>
  );
}
