// Shared payload types for all IPC channels.
// Used by both backend (for sending) and renderer (for receiving).

// Provider events

export interface StartPayload {
  sessionId: string;
  provider: string;
}

export interface ChunkPayload {
  sessionId: string;
  chunk: string;
}

export interface DonePayload {
  sessionId: string;
  fullText: string;
  elapsedSecs: number;
}

export interface ErrorPayload {
  sessionId: string;
  error: string;
  message: string;
}

// App init

export interface AppInit {
  version: string;
  providers: string[];
  defaultProvider: string;
  settings: Record<string, unknown>;
}

// Session

export interface SessionData {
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
