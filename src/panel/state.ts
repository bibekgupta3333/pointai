export type SessionStatus = "idle" | "capturing" | "streaming" | "done" | "error";

export interface ContextInfo {
  activeApp: string;
  cursorX: number;
  cursorY: number;
  selectedText: string;
  regionPath: string | null;
}

export interface PendingApproval {
  toolName: string;
  command: string;
  arguments: string;
}

export interface AppError {
  code: string;
  message: string;
  recoverable: boolean;
  suggestedActions?: string[];
}

export interface Message {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
}

export interface ToolActivityEvent {
  toolName: string;
  status: "running" | "completed" | "failed";
  output?: string;
}

export interface AppState {
  status: SessionStatus;
  sessionId: string | null;
  provider: string | null;
  context: ContextInfo | null;
  messages: Message[];
  error: AppError | null;
  statusText: string;
  pendingApproval: PendingApproval | null;
  toolActivity: ToolActivityEvent | null;
}

export const INITIAL_STATE: AppState = {
  status: "idle",
  sessionId: null,
  provider: null,
  context: null,
  messages: [],
  error: null,
  statusText: "Ready",
  pendingApproval: null,
  toolActivity: null,
};

export type Action =
  | { type: "SET_STATUS"; status: SessionStatus; statusText?: string }
  | { type: "SET_SESSION"; sessionId: string; provider: string }
  | { type: "SET_CONTEXT"; context: ContextInfo }
  | { type: "APPEND_CHUNK"; chunk: string }
  | { type: "ADD_MESSAGE"; role: Message["role"]; content: string; timestamp: number }
  | { type: "SET_ERROR"; error: AppError }
  | { type: "CLEAR_ERROR" }
  | { type: "RESET" }
  | { type: "REPLAY_SESSION"; sessionId: string; provider: string; context: ContextInfo; messages: Message[]; }
  | { type: "SET_PENDING_APPROVAL"; pendingApproval: PendingApproval }
  | { type: "CLEAR_PENDING_APPROVAL" }
  | { type: "SET_TOOL_ACTIVITY"; toolActivity: ToolActivityEvent | null };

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
    case "SET_PENDING_APPROVAL":
      return { ...state, pendingApproval: action.pendingApproval };
    case "CLEAR_PENDING_APPROVAL":
      return { ...state, pendingApproval: null };
    case "SET_TOOL_ACTIVITY":
      return { ...state, toolActivity: action.toolActivity };
    case "RESET":
      return { ...INITIAL_STATE };
    default:
      return state;
  }
}
