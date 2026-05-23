import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef } from "react";
import type { Action } from "./state";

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

export function usePointerEvents(dispatch: React.Dispatch<Action>) {
  const unlisteners = useRef<UnlistenFn[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function setup() {
      const fns = await Promise.all([
        listen<StartPayload>("pointer://provider-start", (e) => {
          if (cancelled) return;
          dispatch({ type: "SET_SESSION", sessionId: e.payload.sessionId, provider: e.payload.provider });
          dispatch({ type: "SET_STATUS", status: "streaming", statusText: `Thinking via ${e.payload.provider}...` });
        }),

        listen<ChunkPayload>("pointer://provider-chunk", (e) => {
          if (cancelled) return;
          dispatch({ type: "APPEND_CHUNK", chunk: e.payload.chunk });
        }),

        listen<DonePayload>("pointer://provider-done", (e) => {
          if (cancelled) return;
          dispatch({ type: "SET_STATUS", status: "done", statusText: `Completed in ${e.payload.elapsedSecs.toFixed(1)}s` });
        }),

        listen<ErrorPayload>("pointer://provider-error", (e) => {
          if (cancelled) return;
          dispatch({
            type: "SET_ERROR",
            error: {
              code: e.payload.error,
              message: e.payload.message,
              recoverable: true,
            },
          });
        }),

        listen<string>("pointer://session-updated", () => {
          // Session was persisted — could reload it via replay_last_session
        }),

        listen("pointer://selection-detected", () => {
          // Triggered by Rust monitoring when text selection is detected
          invoke("handle_text_selection").catch(() => {});
        }),

        listen("pointer://hotkey-triggered", () => {
          // Triggered by Option+Space global hotkey
          invoke("trigger_selection_via_clipboard").catch(() => {});
        }),
      ]);

      if (!cancelled) {
        unlisteners.current = fns;
      }
    }

    setup();

    return () => {
      cancelled = true;
      unlisteners.current.forEach((fn) => fn());
    };
  }, [dispatch]);
}
