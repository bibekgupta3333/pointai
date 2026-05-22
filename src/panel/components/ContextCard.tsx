import { useState } from "react";
import type { ContextInfo } from "../state";

interface ContextCardProps {
  context: ContextInfo;
  capturedAt?: number;
}

const PREVIEW_LINES = 3;

export function ContextCard({ context, capturedAt }: ContextCardProps) {
  const [expanded, setExpanded] = useState(false);
  const lines = context.selectedText.split("\n");
  const isLong = lines.length > PREVIEW_LINES || context.selectedText.length > 300;
  const age = capturedAt ? ago(capturedAt) : null;

  return (
    <div className="context-card">
      <div className="context-card__header">
        <span className="context-card__app">{context.activeApp}</span>
        <span className="context-card__meta">
          {context.regionPath ? "Screen region" : "Text selection"}
        </span>
        {age ? <span className="context-card__meta">{age}</span> : null}
      </div>

      {context.selectedText ? (
        <>
          {context.regionPath ? (
            <div className="context-card__region">
              <span>Screenshot saved at {context.regionPath}</span>
            </div>
          ) : (
            <pre className={`context-card__text${expanded ? " context-card__text--expanded" : ""}`}>
              {expanded ? context.selectedText : lines.slice(0, PREVIEW_LINES).join("\n")}
            </pre>
          )}
          {isLong ? (
            <button className="context-card__expand" onClick={() => setExpanded(!expanded)} type="button">
              {expanded ? "Show less" : "Show all"}
            </button>
          ) : null}
        </>
      ) : (
        <span className="context-card__fallback">
          {context.regionPath ? "Screen region captured." : "No active text selection."}
        </span>
      )}
    </div>
  );
}

function ago(ts: number): string {
  const secs = Math.floor((Date.now() - ts) / 1000);
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.floor(mins / 60)}h ago`;
}
