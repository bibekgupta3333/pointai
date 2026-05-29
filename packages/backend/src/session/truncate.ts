import type { Session, SessionMessage } from "./index.js";

export interface TruncateOptions {
  maxTokens: number;
}

export const DEFAULT_MAX_TOKENS = 4096;

function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function truncateMessages(messages: SessionMessage[], options: TruncateOptions): SessionMessage[] {
  const { maxTokens } = options;
  let totalTokens = 0;
  const result: SessionMessage[] = [];
  for (const msg of messages) {
    const tokens = estimateTokens(msg.content ?? "");
    if (totalTokens + tokens > maxTokens) break;
    totalTokens += tokens;
    result.push(msg);
  }
  return result;
}

export function truncateSession(session: Session, options: TruncateOptions): Session {
  return {
    ...session,
    messages: truncateMessages(session.messages, options),
  };
}
