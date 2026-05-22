import type { Message } from "../state";

interface MessageBubbleProps {
  message: Message;
  isStreaming?: boolean;
}

export function MessageBubble({ message, isStreaming }: MessageBubbleProps) {
  const isUser = message.role === "user";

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
      </div>
    </div>
  );
}
