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
      api.on("pointer://selection-detected", (...args: any[]) => {
        const event = args[0];
        if (event && event.type === "selection-changed" && event.text) {
          console.log("[pointer] event: selection-detected -> text=" + event.text.substring(0, 80));
          api.handleTextSelection({
            pid: event.pid || 0,
            selectedText: event.text,
            appName: event.appName || "",
            selectionBounds: event.bounds || { x: 0, y: 0, width: 0, height: 0 },
          }).catch((e: any) => console.error("[pointer] event: handleTextSelection failed", e));
        } else {
          api.handleTextSelection().catch((e: any) => console.error("[pointer] event: handleTextSelection failed", e));
        }
      }),
    );

    fns.push(
      api.on("pointer://hotkey-triggered", async () => {
        console.log("[pointer] event: hotkey-triggered -> checking access");
        try {
          const trusted = await api.checkAccessibilityTrusted();
          if (!trusted) {
            console.log("[pointer] event: accessibility not trusted, showing prompt");
            window.dispatchEvent(new CustomEvent("pointer:request-accessibility"));
            return;
          }
        } catch { /* fall through to clipboard flow */ }

        console.log("[pointer] event: hotkey-triggered -> calling triggerSelectionViaClipboard");
        try {
          const result = await api.triggerSelectionViaClipboard();
          if (result && result.suggestions && result.suggestions.length > 0) {
            console.log("[pointer] event: got " + result.suggestions.length + " suggestions");
            // Dispatch to PanelApp via custom DOM event — no page navigation
            window.dispatchEvent(new CustomEvent("pointer:show-suggestions", {
              detail: {
                suggestions: result.suggestions,
                selectedText: result.selected_text || result.selectedText || "",
                popupX: result.popupX || 0,
                popupY: result.popupY || 0,
              },
            }));
          }
        } catch (e) {
          console.error("[pointer] event: triggerSelectionViaClipboard failed", e);
        }
      }),
    );

    fns.push(
      api.on("pointer://region-capture", async () => {
        console.log("[pointer] event: region-capture -> capturing region");
        try {
          const result = await api.captureRegionCentered(400, 400);
          if (result && result.path) {
            console.log("[pointer] event: region captured -> " + result.path);
            window.dispatchEvent(new CustomEvent("pointer:region-captured", {
              detail: { path: result.path },
            }));
          }
        } catch (e) {
          console.error("[pointer] event: region-capture failed", e);
        }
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
