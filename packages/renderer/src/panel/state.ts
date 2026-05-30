import type { SessionStatus, ContextInfo, AppError, Message, AppState, Action } from "@pointer/shared";

export type { SessionStatus, ContextInfo, AppError, Message, AppState, Action };

export const INITIAL_STATE: AppState = {
  status: "idle",
  sessionId: null,
  provider: null,
  context: null,
  messages: [],
  error: null,
  statusText: "Ready",
};

export function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "SET_STATUS":
      return { ...state, status: action.status, statusText: action.statusText ?? state.statusText };
    case "SET_SESSION":
      return { ...state, sessionId: action.sessionId, provider: action.provider };
    case "SET_CONTEXT":
      return { ...state, context: action.context };
    case "APPEND_CHUNK": {
      const msgs = [...state.messages];
      const last = msgs.length > 0 ? msgs[msgs.length - 1] : null;
      if (last && last.role === "assistant") {
        msgs[msgs.length - 1] = { ...last, content: last.content + action.chunk };
      } else {
        msgs.push({ role: "assistant", content: action.chunk, timestamp: Date.now() });
      }
      return { ...state, messages: msgs };
    }
    case "ADD_MESSAGE":
      return {
        ...state,
        messages: [...state.messages, { role: action.role, content: action.content, timestamp: action.timestamp }],
      };
    case "SET_ERROR":
      return { ...state, error: action.error, status: "error", statusText: action.error.message };
    case "CLEAR_ERROR":
      return { ...state, error: null, status: state.messages.length > 0 ? "done" : "idle" };
    case "REPLAY_SESSION":
      return {
        ...state,
        sessionId: action.sessionId,
        provider: action.provider,
        context: action.context,
        messages: action.messages,
        status: "done",
        statusText: "Ready",
        error: null,
      };
    case "RESET":
      return { ...INITIAL_STATE };
    case "SET_PROVIDER":
      return { ...state, provider: action.provider };
    default:
      return state;
  }
}
