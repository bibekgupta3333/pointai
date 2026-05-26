import { useState } from "react";

interface ToolCallData {
  name: string;
  arguments: string;
  result?: string;
}

interface AgentTurnCardProps {
  toolCalls: ToolCallData[];
}

export function AgentTurnCard({ toolCalls }: AgentTurnCardProps) {
  const [expanded, setExpanded] = useState<number | null>(null);

  return (
    <div className="agent-turn">
      {toolCalls.map((tc, i) => (
        <div key={i} className="agent-turn__call">
          <div className="agent-turn__header" onClick={() => setExpanded(expanded === i ? null : i)}>
            <span className="agent-turn__icon">⚙</span>
            <span className="agent-turn__name">{tc.name}</span>
            <span className="agent-turn__dot">···</span>
          </div>
          {expanded === i && (
            <div className="agent-turn__body">
              <div className="agent-turn__section">
                <div className="agent-turn__section-title">Arguments</div>
                <pre className="agent-turn__code">{tc.arguments}</pre>
              </div>
              {tc.result && (
                <div className="agent-turn__section">
                  <div className="agent-turn__section-title">Result</div>
                  <pre className="agent-turn__code">{tc.result}</pre>
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
