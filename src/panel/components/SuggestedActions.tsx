interface ActionItem {
  label: string;
  onAction: () => void;
}

interface SuggestedActionsProps {
  actions: ActionItem[];
}

export function SuggestedActions({ actions }: SuggestedActionsProps) {
  if (actions.length === 0) return null;
  return (
    <div className="suggested-actions">
      {actions.slice(0, 4).map((a, i) => (
        <button key={i} className="suggested-actions__chip" onClick={a.onAction} type="button">
          {a.label}
        </button>
      ))}
    </div>
  );
}
