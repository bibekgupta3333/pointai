interface Action {
  label: string;
  onClick: () => void;
}

interface SuggestedActionsProps {
  actions: Action[];
}

export function SuggestedActions({ actions }: SuggestedActionsProps) {
  if (actions.length === 0) return null;
  return (
    <div className="suggested-actions">
      {actions.slice(0, 4).map((a, i) => (
        <button key={i} className="suggested-actions__chip" onClick={a.onClick} type="button">
          {a.label}
        </button>
      ))}
    </div>
  );
}
