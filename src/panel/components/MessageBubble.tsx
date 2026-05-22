import type { Message } from "../state";

interface MessageBubbleProps {
  message: Message;
  isStreaming?: boolean;
}

export function MessageBubble({ message, isStreaming }: MessageBubbleProps) {
  const roleClass = `message-bubble--${message.role}`;
  const label = message.role === "user" ? "You" : message.role === "assistant" ? "Pointer" : "System";

  return (
    <div className={`message-bubble ${roleClass}`}>
      <div className="message-bubble__label">{label}</div>
      <div className="message-bubble__content">
        <pre>{message.content}</pre>
        {isStreaming ? <span className="message-bubble__cursor" /> : null}
      </div>
    </div>
  );
}
