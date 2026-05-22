import type { AppError as AppErrorType } from "../state";

interface ErrorCardProps {
  error: AppErrorType;
  onDismiss?: () => void;
  onRetry?: () => void;
}

export function ErrorCard({ error, onDismiss, onRetry }: ErrorCardProps) {
  return (
    <div className="error-card" role="alert">
      <div className="error-card__header">
        <span className="error-card__icon">&#33;</span>
        <span className="error-card__message">{error.message}</span>
      </div>
      {error.suggestedActions && error.suggestedActions.length > 0 ? (
        <div className="error-card__actions">
          {onRetry ? (
            <button className="error-card__action" onClick={onRetry} type="button">
              Try again
            </button>
          ) : null}
          {error.suggestedActions.map((action, i) => (
            <span key={i} className="error-card__action">{action}</span>
          ))}
          {onDismiss ? (
            <button className="error-card__action" onClick={onDismiss} type="button">
              Dismiss
            </button>
          ) : null}
        </div>
      ) : (
        onDismiss ? (
          <div className="error-card__actions">
            {onRetry ? (
              <button className="error-card__action" onClick={onRetry} type="button">Try again</button>
            ) : null}
            <button className="error-card__action" onClick={onDismiss} type="button">Dismiss</button>
          </div>
        ) : null
      )}
    </div>
  );
}
