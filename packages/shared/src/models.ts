// Shared domain models used across all packages.

export type SessionStatus = "idle" | "capturing" | "streaming" | "done" | "error";

export interface ContextInfo {
  activeApp: string;
  cursorX: number;
  cursorY: number;
  selectedText: string;
  regionPath: string | null;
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

export interface AppState {
  status: SessionStatus;
  sessionId: string | null;
  provider: string | null;
  context: ContextInfo | null;
  messages: Message[];
  error: AppError | null;
  statusText: string;
}

export type Action =
  | { type: "SET_STATUS"; status: SessionStatus; statusText?: string }
  | { type: "SET_SESSION"; sessionId: string; provider: string }
  | { type: "SET_CONTEXT"; context: ContextInfo }
  | { type: "APPEND_CHUNK"; chunk: string }
  | { type: "ADD_MESSAGE"; role: Message["role"]; content: string; timestamp: number }
  | { type: "SET_ERROR"; error: AppError }
  | { type: "CLEAR_ERROR" }
  | { type: "RESET" }
  | { type: "SET_PROVIDER"; provider: string }
  | { type: "REPLAY_SESSION"; sessionId: string; provider: string; context: ContextInfo; messages: Message[] };
