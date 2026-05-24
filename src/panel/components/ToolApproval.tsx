import { useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { PendingApproval } from "../state";

interface ToolApprovalProps {
  approval: PendingApproval;
}

const TIMEOUT_SECS = 30;

export function ToolApproval({ approval }: ToolApprovalProps) {
  const [remaining, setRemaining] = useState(TIMEOUT_SECS);

  useEffect(() => {
    if (remaining <= 0) return;
    const id = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          invoke("deny_tool").catch(() => {});
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [remaining]);

  const handleApprove = useCallback(() => {
    invoke("approve_tool").catch((e) => console.error("[pointer] ToolApproval: approve failed", e));
  }, []);

  const handleDeny = useCallback(() => {
    invoke("deny_tool").catch((e) => console.error("[pointer] ToolApproval: deny failed", e));
  }, []);

  return (
    <div className="tool-approval">
      <div className="tool-approval__header">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
        <span className="tool-approval__title">Approve Tool</span>
      </div>

      <div className="tool-approval__detail">
        <div className="tool-approval__label">Tool</div>
        <div className="tool-approval__value">{approval.toolName}</div>
      </div>

      <div className="tool-approval__detail">
        <div className="tool-approval__label">Command</div>
        <pre className="tool-approval__command">{approval.command}</pre>
      </div>

      {approval.arguments !== "{}" && (
        <div className="tool-approval__detail">
          <div className="tool-approval__label">Arguments</div>
          <pre className="tool-approval__command">{approval.arguments}</pre>
        </div>
      )}

      <div className="tool-approval__timer">Auto-denies in {remaining}s</div>

      <div className="tool-approval__actions">
        <button className="tool-approval__btn tool-approval__btn--deny" onClick={handleDeny}>
          Deny
        </button>
        <button className="tool-approval__btn tool-approval__btn--approve" onClick={handleApprove}>
          Approve
        </button>
      </div>
    </div>
  );
}
