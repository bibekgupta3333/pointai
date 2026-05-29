import { useCallback, useState } from "react";
import type { Message } from "../state";

interface MessageBubbleProps {
  message: Message;
  isStreaming?: boolean;
  onRetry?: () => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - d.getTime()) / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function MessageBubble({ message, isStreaming, onRetry }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(message.content).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }, [message.content]);

  return (
    <div className={`chat-msg ${isUser ? "chat-msg--user" : "chat-msg--assistant"}`}>
      {!isUser ? (
        <div className="chat-msg__avatar">P</div>
      ) : null}
      <div className="chat-msg__body">
        <div className="chat-msg__bubble">
          <pre className="chat-msg__text">{message.content}</pre>
          {isStreaming ? <span className="chat-msg__cursor" /> : null}
        </div>
        <div className="chat-msg__meta">
          <span className="chat-msg__time">{formatTime(message.timestamp)}</span>
          {!isUser && !isStreaming ? (
            <button
              className={`chat-msg__copy ${copied ? "chat-msg__copy--done" : ""}`}
              onClick={handleCopy}
              type="button"
              title="Copy response"
              aria-label="Copy response"
            >
              {copied ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                  <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                </svg>
              )}
            </button>
          ) : null}
          {isUser && !isStreaming && onRetry ? (
            <button
              className="chat-msg__retry"
              onClick={onRetry}
              type="button"
              title="Re-send this message"
              aria-label="Re-send message"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <polyline points="23 4 23 10 17 10" />
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
