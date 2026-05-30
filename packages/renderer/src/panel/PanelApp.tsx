import { useCallback, useEffect, useReducer, useState } from "react";
import type { ContextInfo, Message } from "@pointer/shared";
import { usePointerEvents } from "./usePointerEvents";
import { INITIAL_STATE, reducer } from "./state";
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
import { FloatingBot } from "./components/FloatingBot";
import { SetupWizard } from "./components/SetupWizard";
import { SuggestionOverlay } from "./components/SuggestionOverlay";
import { AccessibilityDialog } from "./components/AccessibilityDialog";
import { EditToast } from "./components/EditToast";

function useAppState() {
  return useReducer(reducer, INITIAL_STATE);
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

function useAgentResult(dispatch: ReturnType<typeof useAppState>[1]) {
  useEffect(() => {
    let cancelled = false;
    let lastMtime = 0;

    console.log("[pointer] useAgentResult: starting poll loop");

    async function poll() {
      try {
        const api = window.electronAPI!;
        const homeDir = await api.getHomeDir();
        if (cancelled) return;
        const jpath = `${homeDir}/.pointer/drawer/last-result.json`;

        const mtime = await api.checkMtime(jpath);
        if (mtime === 0 || mtime === lastMtime) return;
        console.log("[pointer] useAgentResult: new result detected (mtime=" + mtime + ")");
        lastMtime = mtime;

        const json = await api.readFile(jpath);
        if (!json || cancelled) return;
        const last = JSON.parse(json);
        if (!last.result) return;

        if (cancelled) return;
        const ctx: ContextInfo = {
          activeApp: last.context?.activeApp ?? "Unknown",
          cursorX: last.context?.cursorX ?? 0,
          cursorY: last.context?.cursorY ?? 0,
          selectedText: last.context?.selectedText ?? "",
          regionPath: last.regionPath ?? null,
        };
        dispatch({ type: "SET_CONTEXT", context: ctx });

        const resultText = last.result?.output ?? "";
        if (resultText) {
          console.log("[pointer] useAgentResult: result output_len=" + resultText.length);
          dispatch({ type: "ADD_MESSAGE", role: "assistant", content: resultText, timestamp: Date.now() });
        }

          try {
            const summary = await api.startSession({
              context: {
                mode: last.regionPath ? "region" : "text",
                activeApp: ctx.activeApp,
                bundleId: "",
                cursorX: ctx.cursorX,
                cursorY: ctx.cursorY,
                selectedText: ctx.selectedText,
                regionPath: ctx.regionPath,
                source: last.regionPath ? "region" : ctx.selectedText ? "selection" : "clipboard",
                capturedAt: Math.floor(Date.now() / 1000),
              },
              prompt: null,
            });
            if (!cancelled) {
              dispatch({ type: "SET_SESSION", sessionId: summary.id, provider: "opencode" });
              dispatch({ type: "SET_STATUS", status: "done", statusText: "Ready" });
            }
          } catch (e) { console.error("[pointer] useAgentResult: start_session failed", e); }
      } catch { /* no result yet */ }
    }

    const interval = setInterval(poll, 800);
    poll();
    return () => {
      cancelled = true;
      clearInterval(interval);
      console.log("[pointer] useAgentResult: stopping poll loop");
    };
  }, [dispatch]);
}

export function PanelApp() {
  const [state, dispatch] = useAppState();
  usePointerEvents(dispatch);
  useAgentResult(dispatch);

  const params = new URLSearchParams(window.location.search);
  const windowMode = params.get("mode");

  console.log("[pointer] PanelApp: render mode=" + windowMode + ", status=" + state.status + ", msgCount=" + state.messages.length);

  // All hooks must be before early returns (rules-of-hooks)
  // Restore last session on mount
  useEffect(() => {
    console.log("[pointer] PanelApp: mounted, mode=" + windowMode);
    let cancelled = false;
    (async () => {
      try {
        const s = await window.electronAPI!.replayLastSession() as SessionData;
        if (cancelled) return;
        console.log("[pointer] PanelApp: restored session id=" + s.id + ", msgs=" + (s.messages?.length ?? 0));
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
      } catch { console.log("[pointer] PanelApp: no session to restore"); }
    })();
    return () => {
      cancelled = true;
      console.log("[pointer] PanelApp: unmounting");
    };
  }, [dispatch, windowMode]);

  // Esc → toggle mini mode
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        console.log("[pointer] PanelApp: ESC pressed -> toggle_mini");
        window.electronAPI!.toggleMini().catch((e) => console.error("[pointer] PanelApp: toggle_mini failed", e));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Track maximize state to disable header drag region when maximized
  // (prevents macOS from un-maximizing the window on header click)
  const [maximized, setMaximized] = useReducer(
    (_state: boolean, action: { maximized: boolean }) => action.maximized,
    false,
  );

  useEffect(() => {
    const cleanup = window.electronAPI!.on("pointer://window-state-changed", (payload: any) => {
      if (payload && typeof payload.maximized === "boolean") {
        setMaximized(payload);
      }
    });
    return cleanup;
  }, []);

  // Suggestion overlay state — Spotlight-style popup within the main panel
  const [suggestionOverlay, setSuggestionOverlay] = useState<{
    suggestions: any[];
    selectedText: string;
  } | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail && detail.suggestions && detail.suggestions.length > 0) {
        console.log("[pointer] PanelApp: showing suggestion overlay with " + detail.suggestions.length + " chips");
        setSuggestionOverlay({ suggestions: detail.suggestions, selectedText: detail.selectedText || "" });
      }
    };
    window.addEventListener("pointer:show-suggestions", handler);
    return () => window.removeEventListener("pointer:show-suggestions", handler);
  }, []);

  const [showAccessibilityDialog, setShowAccessibilityDialog] = useState(false);

  useEffect(() => {
    const handler = () => {
      console.log("[pointer] PanelApp: showing accessibility dialog");
      setShowAccessibilityDialog(true);
    };
    window.addEventListener("pointer:request-accessibility", handler);
    return () => window.removeEventListener("pointer:request-accessibility", handler);
  }, []);

  // All callbacks must be defined before early returns (rules-of-hooks)
  const handleSend = useCallback(
    async (text: string) => {
      if (!state.sessionId) {
        console.log("[pointer] PanelApp: send skipped - no session");
        return;
      }
      console.log("[pointer] PanelApp: send msg session=" + state.sessionId + ", text_len=" + text.length);
      dispatch({ type: "ADD_MESSAGE", role: "user", content: text, timestamp: Date.now() });
      dispatch({ type: "SET_STATUS", status: "streaming", statusText: "Thinking..." });
      try {
        await window.electronAPI!.sendMessage(state.sessionId, text);
        console.log("[pointer] PanelApp: send_message returned");
      } catch (e) { console.error("[pointer] PanelApp: send_message error", e); }
    },
    [state.sessionId, dispatch],
  );

  const handleCancel = useCallback(async () => {
    console.log("[pointer] PanelApp: cancel requested");
    try { await window.electronAPI!.cancelProvider(); console.log("[pointer] PanelApp: cancelled"); } catch (e) { console.error("[pointer] PanelApp: cancel failed", e); }
  }, []);

  const handleReset = useCallback(() => {
    console.log("[pointer] PanelApp: reset");
    dispatch({ type: "RESET" });
    window.electronAPI!.startSession({
      mode: "text",
      activeApp: "Finder",
      cursorX: 0,
      cursorY: 0,
      selectedText: "",
      regionPath: null,
      source: "clipboard",
      capturedAt: Math.floor(Date.now() / 1000),
    }, undefined).then((summary: any) => {
      console.log("[pointer] PanelApp: new session started after reset, id=" + summary.id);
      dispatch({ type: "SET_SESSION", sessionId: summary.id, provider: summary.provider });
      dispatch({ type: "SET_STATUS", status: "idle", statusText: "Ready" });
    }).catch((e: any) => console.error("[pointer] PanelApp: startSession after reset failed", e));
  }, [dispatch]);

  const handleSuggestedAction = useCallback((label: string) => handleSend(label), [handleSend]);

  const handleRetry = useCallback(() => {
    const lastUserMsg = [...state.messages].reverse().find((m) => m.role === "user");
    if (lastUserMsg) {
      handleSend(lastUserMsg.content);
    }
  }, [state.messages, handleSend]);

  // Mode-specific renders (hooks are all before this point)
  if (windowMode === "bot") {
    return <FloatingBot />;
  }

  if (windowMode === "setup") {
    return <SetupWizard />;
  }

  if (windowMode === "toast") {
    return <EditToast />;
  }

  const hasContent = state.messages.length > 0 || state.error !== null || state.status === "streaming";
  const mode = hasContent ? "structured" : "empty" as const;
  const canSend = state.status !== "streaming" && state.sessionId !== null && state.provider !== null;
  const error = state.error;
  const panelState = state.status === "error" ? "error"
    : state.status === "streaming" ? "streaming"
    : state.status === "done" ? "done"
    : "idle";

  return (
    <main
      id="content"
      className="visible"
      data-panel-state={panelState}
      data-maximized={maximized || undefined}
      aria-live="polite"
    >
      <Header provider={state.provider} status={state.status} onReset={hasContent ? handleReset : undefined} onProviderChange={(id) => dispatch({ type: "SET_PROVIDER", provider: id })} />

      {mode === "empty" ? <EmptyState /> : null}

      {mode === "structured" ? (
        <div className="structured-view">
          {state.context ? <ContextCard context={state.context} /> : null}

          <StatusStrip status={state.status} statusText={state.statusText} />

          <MessageList messages={state.messages} status={state.status} onRetry={handleRetry} />

          {state.status === "done" && state.messages.length > 0 ? (
            <SuggestedActions
              actions={SUGGESTED.map((label) => ({ label, onAction: () => handleSuggestedAction(label) }))}
            />
          ) : null}

          {error && state.status === "error" ? (
            <ErrorCard error={error} onRetry={handleReset} onDismiss={() => dispatch({ type: "CLEAR_ERROR" })} />
          ) : null}
        </div>
      ) : null}

      <div className="chat-composer-wrapper">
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

      {suggestionOverlay ? (
        <SuggestionOverlay
          suggestions={suggestionOverlay.suggestions}
          selectedText={suggestionOverlay.selectedText}
          onClose={() => setSuggestionOverlay(null)}
        />
      ) : null}

      {showAccessibilityDialog ? (
        <AccessibilityDialog onClose={() => setShowAccessibilityDialog(false)} />
      ) : null}
    </main>
  );
}
