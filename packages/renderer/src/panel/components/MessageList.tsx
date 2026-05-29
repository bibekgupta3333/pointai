import { useEffect, useRef } from "react";
import type { Message, SessionStatus } from "../state";
import { MessageBubble } from "./MessageBubble";

interface MessageListProps {
  messages: Message[];
  status: SessionStatus;
  onRetry?: () => void;
}

export function MessageList({ messages, status, onRetry }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) return null;

  const lastUserIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") return i;
    }
    return -1;
  })();

  return (
    <div className="chat-msgs">
      {messages.map((msg, i) => {
        const isLast = i === messages.length - 1;
        const streaming = isLast && msg.role === "assistant" && status === "streaming";
        const showRetry = i === lastUserIdx && status !== "streaming" && onRetry;
        return <MessageBubble key={i} message={msg} isStreaming={streaming} onRetry={showRetry ? onRetry : undefined} />;
      })}
      <div ref={bottomRef} />
    </div>
  );
}
