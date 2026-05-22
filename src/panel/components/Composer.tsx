import { useState, useRef, useCallback, type KeyboardEvent } from "react";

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
    textRef.current?.focus();
  }, [text, disabled, onSend]);

  const handleKey = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    },
    [send],
  );

  if (streaming) {
    return (
      <div className="composer">
        <button className="composer__cancel" onClick={onCancel} type="button">
          Cancel
        </button>
      </div>
    );
  }

  return (
    <div className="composer">
      <textarea
        ref={textRef}
        className="composer__input"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKey}
        placeholder={placeholder ?? "Ask Pointer..."}
        rows={1}
        disabled={disabled}
        aria-label="Follow-up question"
      />
      <button
        className="composer__send"
        onClick={send}
        disabled={disabled || !text.trim()}
        type="button"
        aria-label="Send"
      >
        Send
      </button>
    </div>
  );
}
