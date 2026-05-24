import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";
import type { Action, PendingApproval, ToolActivityEvent } from "./state";

interface StartPayload {
  sessionId: string;
  provider: string;
}

interface ChunkPayload {
  sessionId: string;
  chunk: string;
}

interface DonePayload {
  sessionId: string;
  fullText: string;
  elapsedSecs: number;
}

interface ErrorPayload {
  sessionId: string;
  error: string;
  message: string;
}

interface ToolApprovalPayload {
  toolName: string;
  command: string;
  arguments: Record<string, unknown>;
}

interface ToolApprovalResponsePayload {
  toolName: string;
  approved: boolean;
}

interface ToolActivityPayload {
  toolName: string;
  status: "running" | "completed" | "failed";
  output?: string;
}

export function usePointerEvents(dispatch: React.Dispatch<Action>) {
  const unlisteners = useRef<UnlistenFn[]>([]);
  const isMain = !new URLSearchParams(window.location.search).get("mode");

  useEffect(() => {
    if (!isMain) return;
    let cancelled = false;
    console.log("[pointer] usePointerEvents: setting up event listeners");

    async function setup() {
      const fns = await Promise.all([
        listen<StartPayload>("pointer://provider-start", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: provider-start -> session=" + e.payload.sessionId + ", provider=" + e.payload.provider);
          dispatch({ type: "CLEAR_PENDING_APPROVAL" });
          dispatch({ type: "SET_SESSION", sessionId: e.payload.sessionId, provider: e.payload.provider });
          dispatch({ type: "SET_STATUS", status: "streaming", statusText: `Thinking via ${e.payload.provider}...` });
        }),

        listen<ChunkPayload>("pointer://provider-chunk", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: provider-chunk -> session=" + e.payload.sessionId + ", chunk_len=" + e.payload.chunk.length);
          dispatch({ type: "CLEAR_PENDING_APPROVAL" });
          dispatch({ type: "APPEND_CHUNK", chunk: e.payload.chunk });
        }),

        listen<DonePayload>("pointer://provider-done", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: provider-done -> session=" + e.payload.sessionId + ", elapsed=" + e.payload.elapsedSecs.toFixed(1) + "s");
          dispatch({ type: "CLEAR_PENDING_APPROVAL" });
          dispatch({ type: "SET_STATUS", status: "done", statusText: `Completed in ${e.payload.elapsedSecs.toFixed(1)}s` });
        }),

        listen<ErrorPayload>("pointer://provider-error", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: provider-error -> session=" + e.payload.sessionId + ", error=" + e.payload.error);
          dispatch({ type: "CLEAR_PENDING_APPROVAL" });
          dispatch({
            type: "SET_ERROR",
            error: {
              code: e.payload.error,
              message: e.payload.message,
              recoverable: true,
            },
          });
        }),

        listen<ToolApprovalPayload>("tool:approval-request", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: tool:approval-request -> tool=" + e.payload.toolName + ", command=" + e.payload.command);
          const pending: PendingApproval = {
            toolName: e.payload.toolName,
            command: e.payload.command,
            arguments: JSON.stringify(e.payload.arguments, null, 2),
          };
          dispatch({ type: "SET_PENDING_APPROVAL", pendingApproval: pending });
        }),

        listen<ToolApprovalResponsePayload>("tool:approval-response", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: tool:approval-response -> tool=" + e.payload.toolName + ", approved=" + e.payload.approved);
          dispatch({ type: "CLEAR_PENDING_APPROVAL" });
        }),

        listen<ToolActivityPayload>("tool:activity", (e) => {
          if (cancelled) return;
          console.log("[pointer] event: tool:activity -> tool=" + e.payload.toolName + ", status=" + e.payload.status);
          const activity: ToolActivityEvent = {
            toolName: e.payload.toolName,
            status: e.payload.status,
            output: e.payload.output,
          };
          dispatch({ type: "SET_TOOL_ACTIVITY", toolActivity: activity });
        }),

        listen<string>("pointer://session-updated", () => {
          console.log("[pointer] event: session-updated");
        }),

        listen("pointer://selection-detected", () => {
          console.log("[pointer] event: selection-detected -> calling handle_text_selection");
          invoke("handle_text_selection").catch((e) => console.error("[pointer] event: handle_text_selection failed", e));
        }),

        listen("pointer://hotkey-triggered", () => {
          console.log("[pointer] event: hotkey-triggered -> calling trigger_selection_via_clipboard");
          invoke("trigger_selection_via_clipboard").catch((e) => console.error("[pointer] event: trigger_selection_via_clipboard failed", e));
        }),
      ]);

      if (cancelled) {
        fns.forEach(fn => fn());
        return;
      }
      unlisteners.current = fns;
      console.log("[pointer] usePointerEvents: all " + fns.length + " listeners registered");
    }

    setup();

    return () => {
      cancelled = true;
      console.log("[pointer] usePointerEvents: cleaning up " + unlisteners.current.length + " listeners");
      unlisteners.current.forEach((fn) => fn());
    };
  }, [dispatch, isMain]);
}
