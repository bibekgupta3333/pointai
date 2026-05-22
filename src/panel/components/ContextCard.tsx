import type { ContextInfo } from "../state";

interface ContextCardProps {
  context: ContextInfo;
}

const MAX_PREVIEW = 300;

export function ContextCard({ context }: ContextCardProps) {
  const preview =
    context.selectedText.length > MAX_PREVIEW
      ? context.selectedText.slice(0, MAX_PREVIEW) + "..."
      : context.selectedText;

  return (
    <div className="context-card">
      <div className="context-card__header">
        <span className="context-card__label">Context</span>
        <span className="context-card__app">{context.activeApp}</span>
        <span className="context-card__pos">
          ({context.cursorX}, {context.cursorY})
        </span>
      </div>
      {preview ? <pre className="context-card__text">{preview}</pre> : null}
      {context.regionPath ? (
        <div className="context-card__region">
          <span className="context-card__label">Screenshot</span>
          <span className="context-card__path">{context.regionPath}</span>
        </div>
      ) : null}
    </div>
  );
}
