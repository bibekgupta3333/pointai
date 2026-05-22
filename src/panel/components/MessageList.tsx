import { useEffect, useRef } from "react";
import type { Message, SessionStatus } from "../state";
import { MessageBubble } from "./MessageBubble";

interface MessageListProps {
  messages: Message[];
  status: SessionStatus;
}

export function MessageList({ messages, status }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) return null;

  return (
    <div className="chat-msgs">
      {messages.map((msg, i) => {
        const isLast = i === messages.length - 1;
        const streaming = isLast && msg.role === "assistant" && status === "streaming";
        return <MessageBubble key={i} message={msg} isStreaming={streaming} />;
      })}
      <div ref={bottomRef} />
    </div>
  );
}
