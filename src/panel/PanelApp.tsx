import { useReducer } from "react";
import { useDrawerHtml } from "./useDrawerHtml";
import { usePointerEvents } from "./usePointerEvents";
import { INITIAL_STATE, reducer, type AppState, type Action } from "./state";
import { Header, ContextCard, MessageList, ErrorCard, EmptyState } from "./components";

function useAppState(): [AppState, React.Dispatch<Action>] {
  return useReducer(reducer, INITIAL_STATE);
}

function useAppMode(state: AppState, drawerHtml: string, drawerError: string | null) {
  const hasEventContent = state.messages.length > 0 || state.error !== null;
  const hasDrawerContent = drawerHtml.length > 0 && !hasEventContent;

  return {
    mode: hasEventContent ? "structured" : hasDrawerContent ? "drawer" : "empty" as const,
    html: hasDrawerContent ? drawerHtml : "",
    error: state.error ?? (drawerError ? { code: "DRAWER_ERROR", message: drawerError, recoverable: true } : null),
  };
}

export function PanelApp() {
  const [state, dispatch] = useAppState();
  usePointerEvents(dispatch);

  const { html, drawerPath, error: drawerError } = useDrawerHtml();
  const { mode, error } = useAppMode(state, html, drawerError);
  const visible = mode !== "empty" || state.status === "error";

  return (
    <main id="content" className={visible ? "visible" : ""} aria-live="polite">
      {mode === "empty" ? <EmptyState drawerPath={drawerPath} /> : null}

      {mode === "structured" ? (
        <div className="structured-view">
          <Header
            provider={state.provider}
            status={state.status}
            statusText={state.statusText}
            onReset={() => dispatch({ type: "RESET" })}
          />
          {state.context ? <ContextCard context={state.context} /> : null}
          <MessageList messages={state.messages} status={state.status} />
          {error && state.status === "error" ? (
            <ErrorCard error={error} onDismiss={() => dispatch({ type: "CLEAR_ERROR" })} />
          ) : null}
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
