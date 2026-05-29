const MAX_PROMPT_LENGTH = 8000;
const MAX_TEXT_LENGTH = 2000;
const MAX_HISTORY = 10;
const MAX_MESSAGE_LENGTH = 2000;

export interface PromptMessage {
  role: "user" | "assistant" | "system";
  content: string;
  timestamp: number;
}

export interface PromptContext {
  activeApp: string;
  cursorX: number;
  cursorY: number;
  selectedText: string;
  regionPath: string | null;
}

export function buildTextPrompt(context: PromptContext, messages: PromptMessage[]): string {
  const parts: string[] = [];

  parts.push(contextHeader(context));

  const selected = context.selectedText.trim();
  if (selected) {
    parts.push(`Selected text:\n${truncate(selected, MAX_TEXT_LENGTH)}`);
  }

  appendHistory(parts, messages);
  return truncateTotal(parts.join("\n\n"));
}

export function buildRegionPrompt(context: PromptContext, messages: PromptMessage[]): string {
  const parts: string[] = [];

  parts.push(contextHeader(context));

  if (context.regionPath) {
    parts.push(`Screenshot: ${context.regionPath}`);
  }

  parts.push(
    "Note: A screenshot was captured but this provider does not support " +
    "image upload. The screenshot path is included above for reference. " +
    "Please describe what you see in the screenshot if applicable."
  );

  appendHistory(parts, messages);
  return truncateTotal(parts.join("\n\n"));
}

function contextHeader(context: PromptContext): string {
  return `App: ${context.activeApp}\nCursor: (${context.cursorX}, ${context.cursorY})`;
}

function appendHistory(parts: string[], messages: PromptMessage[]): void {
  if (messages.length === 0) return;

  if (messages.length > MAX_HISTORY) {
    const skipped = messages.length - MAX_HISTORY;
    parts.push(`[... ${skipped} earlier messages omitted]`);
    messages = messages.slice(messages.length - MAX_HISTORY);
  }

  for (const msg of messages) {
    const role = msg.role === "user" ? "User" : msg.role === "assistant" ? "Assistant" : "System";
    const content = truncate(msg.content, MAX_MESSAGE_LENGTH);
    parts.push(`${role}: ${content}`);
  }
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s;
  const head = s.slice(0, max);
  return `${head}... [truncated ${s.length - max} chars]`;
}

function truncateTotal(full: string): string {
  if (full.length <= MAX_PROMPT_LENGTH) return full;
  const head = full.slice(0, MAX_PROMPT_LENGTH);
  const omitted = full.length - MAX_PROMPT_LENGTH;
  return `${head}...\n[Prompt truncated: ${omitted} characters omitted]`;
}
