import { useEffect, useRef } from "react";
import type { Action } from "@pointer/shared";

export function usePointerEvents(dispatch: React.Dispatch<Action>) {
  const cleanups = useRef<Array<() => void>>([]);

  useEffect(() => {
    let cancelled = false;
    console.log("[pointer] usePointerEvents: setting up event listeners");

    const api = window.electronAPI;
    if (!api) return;

    const fns: Array<() => void> = [];

    fns.push(
      api.on("pointer://provider-start", (...args: any[]) => {
        if (cancelled) return;
        const payload = args[0] as { sessionId: string; provider: string };
        if (!payload) return;
        console.log("[pointer] event: provider-start -> session=" + payload.sessionId + ", provider=" + payload.provider);
        dispatch({ type: "SET_SESSION", sessionId: payload.sessionId, provider: payload.provider });
        dispatch({ type: "SET_STATUS", status: "streaming", statusText: `Thinking via ${payload.provider}...` });
      }),
    );

    fns.push(
      api.on("pointer://provider-chunk", (...args: any[]) => {
        if (cancelled) return;
        const payload = args[0] as { sessionId: string; chunk: string };
        if (!payload) return;
        console.log("[pointer] event: provider-chunk -> session=" + payload.sessionId + ", chunk_len=" + payload.chunk.length);
        dispatch({ type: "APPEND_CHUNK", chunk: payload.chunk });
      }),
    );

    fns.push(
      api.on("pointer://provider-done", (...args: any[]) => {
        if (cancelled) return;
        const payload = args[0] as { sessionId: string; fullText: string; elapsedSecs: number };
        if (!payload) return;
        console.log("[pointer] event: provider-done -> session=" + payload.sessionId + ", elapsed=" + payload.elapsedSecs.toFixed(1) + "s");
        dispatch({ type: "SET_STATUS", status: "done", statusText: `Completed in ${payload.elapsedSecs.toFixed(1)}s` });
      }),
    );

    fns.push(
      api.on("pointer://provider-error", (...args: any[]) => {
        if (cancelled) return;
        const payload = args[0] as { sessionId: string; error: string; message: string };
        if (!payload) return;
        console.log("[pointer] event: provider-error -> session=" + payload.sessionId + ", error=" + payload.error);
        dispatch({
          type: "SET_ERROR",
          error: {
            code: payload.error,
            message: payload.message,
            recoverable: true,
          },
        });
      }),
    );

    fns.push(
      api.on("pointer://session-updated", () => {
        console.log("[pointer] event: session-updated");
      }),
    );

    fns.push(
      api.on("pointer://selection-detected", () => {
        console.log("[pointer] event: selection-detected -> calling handleTextSelection");
        api.handleTextSelection().catch((e) => console.error("[pointer] event: handleTextSelection failed", e));
      }),
    );

    fns.push(
      api.on("pointer://hotkey-triggered", () => {
        console.log("[pointer] event: hotkey-triggered -> calling triggerSelectionViaClipboard");
        api.triggerSelectionViaClipboard().catch((e) => console.error("[pointer] event: triggerSelectionViaClipboard failed", e));
      }),
    );

    if (!cancelled) {
      cleanups.current = fns;
      console.log("[pointer] usePointerEvents: all " + fns.length + " listeners registered");
    }

    return () => {
      cancelled = true;
      console.log("[pointer] usePointerEvents: cleaning up " + cleanups.current.length + " listeners");
      cleanups.current.forEach((fn) => fn());
    };
  }, [dispatch]);
}
