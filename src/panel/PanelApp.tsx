import { useCallback, useEffect, useReducer } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useDrawerHtml } from "./useDrawerHtml";
import { usePointerEvents } from "./usePointerEvents";
import { INITIAL_STATE, reducer, type ContextInfo, type Message } from "./state";
import { listen } from "@tauri-apps/api/event";
import {
  Header,
  ContextCard,
  StatusStrip,
  MessageList,
  SuggestedActions,
  ErrorCard,
  EmptyState,
  Footer,
  Composer,
} from "./components";

function useAppState() {
  return useReducer(reducer, INITIAL_STATE);
}

function useAppMode(
  state: ReturnType<typeof useAppState>[0],
  drawerHtml: string,
  drawerError: string | null,
) {
  const hasEventContent = state.messages.length > 0 || state.error !== null;
  const hasDrawerContent = drawerHtml.length > 0 && !hasEventContent;

  return {
    mode: hasEventContent ? "structured" : hasDrawerContent ? "drawer" : "empty" as const,
    html: hasDrawerContent ? drawerHtml : "",
    error: state.error ?? (
      drawerError ? { code: "DRAWER_ERROR", message: drawerError, recoverable: true } : null
    ),
  };
}

interface SessionData {
  id: string;
  provider: string;
  context: {
    activeApp: string;
    cursorX: number;
    cursorY: number;
    selectedText: string;
    regionPath: string | null;
  };
  messages: Array<{ role: string; content: string; timestamp: number }>;
  status: string;
}

const SUGGESTED = [
  "Explain this",
  "Fix it",
  "Summarize",
];

export function PanelApp() {
  const [state, dispatch] = useAppState();
  usePointerEvents(dispatch);

  const { html, drawerPath, error: drawerError } = useDrawerHtml();
  const { mode, error } = useAppMode(state, html, drawerError);
  const visible = mode !== "empty" || state.status === "error";

  // Restore last session on mount so follow-ups work
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const s = await invoke<SessionData>("replay_last_session");
        if (cancelled) return;
        const ctx: ContextInfo = {
          activeApp: s.context.activeApp,
          cursorX: s.context.cursorX,
          cursorY: s.context.cursorY,
          selectedText: s.context.selectedText,
          regionPath: s.context.regionPath ?? null,
        };
        const msgs: Message[] = (s.messages ?? []).map((m: SessionData["messages"][0]) => ({
          role: m.role as Message["role"],
          content: m.content,
          timestamp: m.timestamp,
        }));
        dispatch({ type: "REPLAY_SESSION", sessionId: s.id, provider: s.provider, context: ctx, messages: msgs });
      } catch {
        // no session to replay
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Esc → toggle mini mode; listen for window-mode events
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        invoke("toggle_mini").catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleSend = useCallback(
    async (text: string) => {
      if (!state.sessionId) return;
      dispatch({ type: "ADD_MESSAGE", role: "user", content: text, timestamp: Date.now() });
      dispatch({ type: "SET_STATUS", status: "streaming", statusText: "Thinking..." });
      try {
        await invoke("send_message", { sessionId: state.sessionId, message: text });
      } catch {
        // error already handled by PROVIDER_ERROR event via usePointerEvents
      }
    },
    [state.sessionId],
  );

  const handleCancel = useCallback(async () => {
    try {
      await invoke("cancel_provider");
    } catch { /* ignore */ }
  }, []);

  const handleReset = useCallback(() => dispatch({ type: "RESET" }), [dispatch]);

  const handleSuggestedAction = useCallback(
    (label: string) => {
      handleSend(label);
    },
    [handleSend],
  );

  const canSend = state.status !== "streaming" && state.sessionId !== null && state.provider !== null;
  const panelState = state.status === "error" ? "error"
    : state.status === "streaming" ? "streaming"
    : state.status === "done" ? "done"
    : "idle";

  return (
    <main
      id="content"
      className={visible ? "visible" : ""}
      data-panel-state={panelState}
      aria-live="polite"
    >
      {mode === "empty" ? <EmptyState drawerPath={drawerPath} /> : null}

      {mode === "structured" ? (
        <div className="structured-view">
          <Header provider={state.provider} status={state.status} onReset={handleReset} />

          {state.context ? <ContextCard context={state.context} /> : null}

          <StatusStrip status={state.status} statusText={state.statusText} />

          <MessageList messages={state.messages} status={state.status} />

          {state.status === "done" && state.messages.length > 0 ? (
            <SuggestedActions
              actions={SUGGESTED.map((label) => ({
                label,
                onAction: () => handleSuggestedAction(label),
              }))}
            />
          ) : null}

          {error && state.status === "error" ? (
            <ErrorCard
              error={error}
              onRetry={handleReset}
              onDismiss={() => dispatch({ type: "CLEAR_ERROR" })}
            />
          ) : null}

          <Composer
            onSend={handleSend}
            onCancel={handleCancel}
            disabled={!canSend}
            streaming={state.status === "streaming"}
            placeholder={state.context?.regionPath
              ? "Ask about this screenshot..."
              : state.context?.selectedText
                ? "Ask about this selection..."
                : "Ask Pointer..."}
          />

          <Footer />
        </div>
      ) : null}

      {mode === "drawer" ? (
        <div dangerouslySetInnerHTML={{ __html: html }} />
      ) : null}

      {error && mode !== "structured" && state.status !== "error" ? (
        <ErrorCard error={error} />
      ) : null}
    </main>
  );
}
