import { useState, useRef, useCallback, useEffect, type KeyboardEvent } from "react";
import type { CommandDef } from "../lib/commands";

import { VoiceButton } from "./VoiceButton";

interface ComposerProps {
  onSend: (text: string) => void;
  onCancel: () => void;
  disabled: boolean;
  streaming: boolean;
  placeholder?: string;
  commands?: CommandDef[];
  dispatch?: (action: unknown) => void;
}

export function Composer({ onSend, onCancel, disabled, streaming, placeholder, commands, dispatch }: ComposerProps) {
  const [text, setText] = useState("");
  const [showCommands, setShowCommands] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const filteredRef = useRef<CommandDef[]>([]);

  const matched = showCommands && commands ? commands.filter((c) => {
    const parts = text.split(" ");
    const partial = parts[0] ?? "/";
    return partial.length > 0 && partial.startsWith(c.command.slice(0, partial.length));
  }) : [];

  filteredRef.current = matched;

  useEffect(() => {
    setSelectedIndex(0);
  }, [text]);

  const send = useCallback(() => {
    const trimmed = text.trim();
    if (!trimmed || disabled) return;

    if (trimmed.startsWith("/") && commands && dispatch) {
      const parts = trimmed.split(" ");
      const cmdName = parts[0];
      const args = parts.slice(1);
      const cmd = commands.find((c) => c.command === cmdName);
      if (cmd) {
        const result = cmd.handler(args, dispatch);
        if (typeof result === "string") {
          dispatch({ type: "ADD_MESSAGE", role: "assistant", content: result, timestamp: Date.now() } as never);
        }
        setText("");
        setShowCommands(false);
        return;
      }
      const closeMatch = commands.find((c) => c.command.startsWith(cmdName));
      if (closeMatch) {
        setText(closeMatch.command + " ");
        textRef.current?.focus();
        return;
      }
    }

    onSend(trimmed);
    setText("");
    setShowCommands(false);
    textRef.current?.focus();
  }, [text, disabled, onSend, commands, dispatch]);

  const handleChange = useCallback((value: string) => {
    setText(value);
    setShowCommands(value.startsWith("/"));
  }, []);

  const handleKey = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (showCommands && filteredRef.current.length > 0) {
        if (e.key === "ArrowDown") {
          e.preventDefault();
          setSelectedIndex((i) => Math.min(i + 1, filteredRef.current.length - 1));
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          setSelectedIndex((i) => Math.max(i - 1, 0));
          return;
        }
        if (e.key === "Escape") {
          e.preventDefault();
          setShowCommands(false);
          return;
        }
        if (e.key === "Tab" || (e.key === "Enter" && filteredRef.current.length > 0)) {
          e.preventDefault();
          const selected = filteredRef.current[selectedIndex];
          if (selected) {
            setText(selected.command + " ");
            setShowCommands(true);
            textRef.current?.focus();
          }
          return;
        }
      }
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send();
      }
    },
    [showCommands, selectedIndex, send],
  );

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
      {showCommands && matched.length > 0 ? (
        <div className="chat-composer__commands" role="listbox" aria-label="Commands">
          {matched.map((cmd, i) => (
            <button
              key={cmd.command}
              className={`chat-composer__command-item${i === selectedIndex ? " chat-composer__command-item--selected" : ""}`}
              role="option"
              aria-selected={i === selectedIndex}
              onMouseDown={(e) => {
                e.preventDefault();
                setText(cmd.command + " ");
                setShowCommands(true);
                textRef.current?.focus();
              }}
            >
              <span className="chat-composer__command-name">{cmd.command}</span>
              <span className="chat-composer__command-desc">{cmd.description}</span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="chat-composer__inner">
        <textarea
          ref={textRef}
          className="chat-composer__input"
          value={text}
          onChange={(e) => handleChange(e.target.value)}
          onKeyDown={handleKey}
          placeholder={placeholder ?? "Message Pointer..."}
          rows={1}
          disabled={disabled}
          aria-label="Message"
        />
        <VoiceButton onResult={(t) => { setText((prev) => prev + t); }} />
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
