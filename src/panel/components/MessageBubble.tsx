import { useCallback } from "react";
import { useTTS } from "../hooks/useTTS";
import type { Message } from "../state";

interface MessageBubbleProps {
  message: Message;
  isStreaming?: boolean;
}

export function MessageBubble({ message, isStreaming }: MessageBubbleProps) {
  const isUser = message.role === "user";
  const { speaking, toggle } = useTTS();

  const handleSpeak = useCallback(() => {
    if (!isUser && message.content) {
      toggle(message.content);
    }
  }, [isUser, message.content, toggle]);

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
        {!isUser && !isStreaming && message.content ? (
          <button
            className="chat-msg__speak"
            onClick={handleSpeak}
            type="button"
            aria-label={speaking ? "Stop speaking" : "Read aloud"}
          >
            {speaking ? (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M19.07 4.93a10 10 0 010 14.14" />
                <path d="M15.54 8.46a5 5 0 010 7.07" />
              </svg>
            )}
          </button>
        ) : null}
      </div>
    </div>
  );
}
