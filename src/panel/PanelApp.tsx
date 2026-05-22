import { useCallback, useReducer } from "react";
import { useDrawerHtml } from "./useDrawerHtml";
import { usePointerEvents } from "./usePointerEvents";
import { INITIAL_STATE, reducer, type Action } from "./state";
import {
  Header,
  ContextCard,
  StatusStrip,
  MessageList,
  SuggestedActions,
  ErrorCard,
  EmptyState,
  Footer,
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

const SUGGESTED = [
  { label: "Explain this" },
  { label: "Fix it" },
  { label: "Summarize" },
];

export function PanelApp() {
  const [state, dispatch] = useAppState();
  usePointerEvents(dispatch);

  const { html, drawerPath, error: drawerError } = useDrawerHtml();
  const { mode, error } = useAppMode(state, html, drawerError);
  const visible = mode !== "empty" || state.status === "error";

  const handleReset = useCallback(() => dispatch({ type: "RESET" }), [dispatch]);

  return (
    <main
      id="content"
      className={visible ? "visible" : ""}
      data-panel-state={state.status === "error" ? "error" : state.status === "streaming" ? "streaming" : state.status === "done" ? "done" : "idle"}
      aria-live="polite"
    >
      {mode === "empty" ? <EmptyState drawerPath={drawerPath} /> : null}

      {mode === "structured" ? (
        <div className="structured-view">
          <Header
            provider={state.provider}
            status={state.status}
            onReset={handleReset}
          />

          {state.context ? <ContextCard context={state.context} /> : null}

          <StatusStrip status={state.status} statusText={state.statusText} />

          <MessageList messages={state.messages} status={state.status} />

          {state.status === "done" && state.messages.length > 0 ? (
            <SuggestedActions
              actions={SUGGESTED.map((a) => ({
                label: a.label,
                onClick: () => {
                  dispatch({
                    type: "ADD_MESSAGE",
                    role: "user",
                    content: a.label,
                    timestamp: Date.now(),
                  });
                },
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
