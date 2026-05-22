import type { SessionStatus } from "../state";

interface HeaderProps {
  provider: string | null;
  status: SessionStatus;
  statusText: string;
  onReset?: () => void;
}

const STATUS_LABELS: Record<SessionStatus, string> = {
  idle: "idle",
  capturing: "capturing",
  streaming: "streaming",
  done: "done",
  error: "error",
};

export function Header({ provider, status, statusText, onReset }: HeaderProps) {
  return (
    <div className="panel-header">
      <div className="panel-header__left">
        <span className="panel-header__title">Pointer</span>
        {provider ? <span className="panel-header__provider">{provider}</span> : null}
        <span className={`panel-header__status panel-header__status--${STATUS_LABELS[status]}`}>
          {statusText}
        </span>
      </div>
      {onReset && status !== "idle" ? (
        <button className="panel-header__reset" onClick={onReset} title="Clear conversation">
          &times;
        </button>
      ) : null}
    </div>
  );
}
