import type { AppError as AppErrorType } from "../state";

interface ErrorCardProps {
  error: AppErrorType;
  onDismiss?: () => void;
  onRetry?: () => void;
}

export function ErrorCard({ error, onDismiss, onRetry }: ErrorCardProps) {
  return (
    <div className="chat-error" role="alert">
      <div className="chat-error__header">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        <span className="chat-error__text">{error.message}</span>
      </div>
      <div className="chat-error__actions">
        {onRetry ? <button className="chat-error__btn" onClick={onRetry}>Retry</button> : null}
        {onDismiss ? <button className="chat-error__btn" onClick={onDismiss}>Dismiss</button> : null}
      </div>
    </div>
  );
}
