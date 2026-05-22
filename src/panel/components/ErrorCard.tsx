import type { AppError as AppErrorType } from "../state";

interface ErrorCardProps {
  error: AppErrorType;
  onDismiss?: () => void;
}

export function ErrorCard({ error, onDismiss }: ErrorCardProps) {
  return (
    <div className="error-card">
      <div className="error-card__header">
        <span className="error-card__code">{error.code}</span>
        {error.recoverable ? <span className="error-card__badge">recoverable</span> : null}
      </div>
      <p className="error-card__message">{error.message}</p>
      {error.suggestedActions && error.suggestedActions.length > 0 ? (
        <ul className="error-card__actions">
          {error.suggestedActions.map((action, i) => (
            <li key={i}>{action}</li>
          ))}
        </ul>
      ) : null}
      {onDismiss ? (
        <button className="error-card__dismiss" onClick={onDismiss}>
          Dismiss
        </button>
      ) : null}
    </div>
  );
}
