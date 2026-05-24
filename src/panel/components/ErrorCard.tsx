import { invoke } from "@tauri-apps/api/core";
import { useCallback } from "react";
import type { AppError as AppErrorType } from "../state";

interface ErrorCardProps {
  error: AppErrorType;
  onDismiss?: () => void;
  onRetry?: () => void;
}

function getSeverity(error: AppErrorType): "fatal" | "recoverable" | "info" {
  if (
    error.code === "INTERNAL_ERROR" ||
    error.code === "STORAGE_SETUP_FAILED" ||
    error.code === "PATH_NOT_ALLOWED"
  ) {
    return "fatal";
  }
  if (error.recoverable) return "recoverable";
  return "info";
}

export function ErrorCard({ error, onDismiss, onRetry }: ErrorCardProps) {
  const severity = getSeverity(error);
  const actions = error.suggestedActions ?? [];

  const handleAction = useCallback(
    (action: string) => {
      const lower = action.toLowerCase();
      if (lower.includes("settings") || lower.includes("api key")) {
        invoke("open_system_settings").catch(() => {});
      } else if (lower.includes("install") || lower.includes("cli")) {
        invoke("get_home_dir").catch(() => {});
      }
    },
    [],
  );

  return (
    <div className={`chat-error chat-error--${severity}`} role="alert">
      <div className="chat-error__header">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="8" x2="12" y2="12" />
          <line x1="12" y1="16" x2="12.01" y2="16" />
        </svg>
        <span className="chat-error__text">{error.message}</span>
      </div>
      {actions.length > 0 ? (
        <div className="chat-error__suggested">
          {actions.map((action, i) => (
            <button
              key={i}
              className="chat-error__suggested-btn"
              onClick={() => handleAction(action)}
            >
              {action}
            </button>
          ))}
        </div>
      ) : null}
      <div className="chat-error__actions">
        {onRetry ? <button className="chat-error__btn" onClick={onRetry}>Retry</button> : null}
        {onDismiss ? <button className="chat-error__btn" onClick={onDismiss}>Dismiss</button> : null}
      </div>
    </div>
  );
}
