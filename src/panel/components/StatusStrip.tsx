import type { SessionStatus } from "../state";

interface StatusStripProps {
  status: SessionStatus;
  statusText: string;
}

const STATUS_LABELS: Record<SessionStatus, string> = {
  idle: "idle",
  capturing: "capturing",
  streaming: "streaming",
  done: "done",
  error: "error",
};

export function StatusStrip({ status, statusText }: StatusStripProps) {
  const stateClass = STATUS_LABELS[status];
  return (
    <div className="status-strip" role="status" aria-live="polite">
      <span className={`status-strip__dot status-strip__dot--${stateClass}`} />
      <span className="status-strip__label">{statusText}</span>
    </div>
  );
}
