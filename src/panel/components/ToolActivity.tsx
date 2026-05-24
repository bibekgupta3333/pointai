import type { ToolActivityEvent } from "../state";

interface ToolActivityProps {
  activity: ToolActivityEvent;
}

export function ToolActivity({ activity }: ToolActivityProps) {
  if (activity.status === "running") {
    return (
      <div className="tool-activity tool-activity--running">
        <span className="tool-activity__spinner" />
        <span className="tool-activity__name">{activity.toolName}</span>
      </div>
    );
  }

  return (
    <div className={`tool-activity tool-activity--${activity.status}`}>
      <span className="tool-activity__icon">
        {activity.status === "completed" ? (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <polyline points="20 6 9 17 4 12" />
          </svg>
        ) : (
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="15" y1="9" x2="9" y2="15" />
            <line x1="9" y1="9" x2="15" y2="15" />
          </svg>
        )}
      </span>
      <span className="tool-activity__name">{activity.toolName}</span>
      {activity.output && (
        <pre className="tool-activity__output">{activity.output}</pre>
      )}
    </div>
  );
}
