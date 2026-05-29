import { useState, useRef, useCallback, useEffect, type KeyboardEvent } from "react";

interface ComposerProps {
  onSend: (text: string) => void;
  onCancel: () => void;
  disabled: boolean;
  streaming: boolean;
  placeholder?: string;
}

export function Composer({ onSend, onCancel, disabled, streaming, placeholder }: ComposerProps) {
  const [text, setText] = useState("");
  const textRef = useRef<HTMLTextAreaElement>(null);

  const send = useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setText("");
    if (textRef.current) {
      textRef.current.style.height = "auto";
    }
    textRef.current?.focus();
  }, [text, disabled, onSend]);

  const handleKey = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        send();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        send();
      }
    },
    [send],
  );

  // Auto-resize textarea as content grows
  useEffect(() => {
    const el = textRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 160) + "px";
  }, [text]);

  if (streaming) {
    return (
      <div className="chat-composer">
        <button className="chat-composer__cancel" onClick={onCancel} type="button">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
          Stop
        </button>
      </div>
    );
  }

  return (
    <div className="chat-composer">
      <div className="chat-composer__inner">
        <textarea
          ref={textRef}
          className="chat-composer__input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKey}
          placeholder={placeholder ?? "Message Pointer..."}
          rows={1}
          disabled={disabled}
          aria-label="Message"
        />
        <button
          className="chat-composer__send"
          onClick={send}
          disabled={disabled || !text.trim()}
          type="button"
          aria-label="Send"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="22" y1="2" x2="11" y2="13" />
            <polygon points="22 2 15 22 11 13 2 9 22 2" />
          </svg>
        </button>
      </div>
    </div>
  );
}
