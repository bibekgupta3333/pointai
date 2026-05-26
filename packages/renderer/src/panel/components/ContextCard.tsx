import { useState } from "react";
import type { ContextInfo } from "../state";

interface ContextCardProps {
  context: ContextInfo;
}

export function ContextCard({ context }: ContextCardProps) {
  const [expanded, setExpanded] = useState(false);
  const hasText = context.selectedText.length > 0;
  const isLong = context.selectedText.length > 200;

  return (
    <div className="chat-context">
      <div className="chat-context__header" onClick={() => setExpanded(!expanded)}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
        <span className="chat-context__app">{context.activeApp}</span>
        <span className="chat-context__meta">
          {context.regionPath ? "Region" : hasText ? `${context.selectedText.length} chars` : "No selection"}
        </span>
      </div>
      {expanded && context.regionPath ? (
        <div className="chat-context__detail">{context.regionPath}</div>
      ) : null}
      {expanded && hasText ? (
        <pre className="chat-context__text">
          {isLong && !expanded ? context.selectedText.slice(0, 200) + "..." : context.selectedText}
        </pre>
      ) : null}
    </div>
  );
}
