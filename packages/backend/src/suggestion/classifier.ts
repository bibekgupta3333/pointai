export interface SuggestionRequest {
  pid: number;
  selectedText: string;
  appName: string;
  selectionBounds: { x: number; y: number; width: number; height: number };
}

export interface SuggestionItem {
  label: string;
  promptTemplate: string;
  icon: string;
}

export interface SuggestionResponse {
  suggestions: SuggestionItem[];
  selectedText: string;
  popupX: number;
  popupY: number;
}

const API_KEY_REGEX = /[A-Za-z0-9_-]{20,}(?:[= ]|$)/;
const URL_REGEX = /https?:\/\/[^\s"']+/;
const CODE_BLOCK_REGEX = /```[\s\S]*?```/;
const STACK_TRACE_REGEX = /(?:Error|Exception|at\s+\w+\.\w+|in\s+\w+\.\w+:\d+)/;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const TECH_JARGON_REGEX = /\b(?:API|SDK|JSON|REST|HTTP|SSH|CLI|GUI|ORM|SQL|NoSQL|CRUD|JWT|OAuth|WebSocket|gRPC|Docker|Kubernetes|CI\/CD|DevOps|Agile|Scrum|MVP|HTTPS|TLS|SSL|DNS|AWS|GCP|Azure)\b/;
const ERROR_REGEX = /(?:error|fail|exception|crash|bug|broken|doesn't work|not working)/i;

export function computeSuggestions(request: SuggestionRequest, screenSize: { width: number; height: number }): SuggestionResponse {
  const { selectedText, selectionBounds } = request;
  const suggestions: SuggestionItem[] = [];
  const text = selectedText.trim();

  if (!text) {
    return { suggestions: [], selectedText: text, popupX: selectionBounds.x, popupY: selectionBounds.y + selectionBounds.height };
  }

  if (STACK_TRACE_REGEX.test(text) || ERROR_REGEX.test(text)) {
    suggestions.push({ label: "Fix this error", promptTemplate: "Fix this error:\n{text}", icon: "bug" });
    suggestions.push({ label: "Explain this error", promptTemplate: "Explain this error:\n{text}", icon: "help" });
  }

  if (API_KEY_REGEX.test(text) && text.length > 20) {
    suggestions.push({ label: "Regenerate this key", promptTemplate: "This looks like an API key or token. Suggest a replacement:\n{text}", icon: "key" });
  }

  if (URL_REGEX.test(text)) {
    suggestions.push({ label: "Open in browser", promptTemplate: "Open this URL: {text}", icon: "link" });
    suggestions.push({ label: "Summarize link", promptTemplate: "Summarize what's at this URL: {text}", icon: "summary" });
  }

  if (CODE_BLOCK_REGEX.test(text) || (text.includes("{") && text.includes("}")) || text.includes("function") || text.includes("class ")) {
    suggestions.push({ label: "Refactor this code", promptTemplate: "Refactor this code:\n```\n{text}\n```\nImproved version:", icon: "refactor" });
    suggestions.push({ label: "Explain this code", promptTemplate: "Explain this code:\n```\n{text}\n```", icon: "code" });
    suggestions.push({ label: "Add tests", promptTemplate: "Write tests for this code:\n```\n{text}\n```", icon: "test" });
  }

  if (STACK_TRACE_REGEX.test(text) && !suggestions.some((s) => s.label === "Analyze this log")) {
    suggestions.push({ label: "Analyze this log", promptTemplate: "Analyze this log output:\n{text}", icon: "analyze" });
  }

  if (EMAIL_REGEX.test(text)) {
    suggestions.push({ label: "Send email", promptTemplate: "Compose an email for this address: {text}", icon: "mail" });
    suggestions.push({ label: "Explain this email", promptTemplate: "Explain this email:\n{text}", icon: "help" });
  }

  if (TECH_JARGON_REGEX.test(text)) {
    suggestions.push({ label: "Explain this term", promptTemplate: "Explain what this means in simple terms:\n{text}", icon: "book" });
  }

  if (suggestions.length === 0) {
    suggestions.push({ label: "Summarize", promptTemplate: "Summarize this:\n{text}", icon: "summary" });
    suggestions.push({ label: "Explain", promptTemplate: "Explain this:\n{text}", icon: "help" });
    suggestions.push({ label: "Translate", promptTemplate: "Translate this to English:\n{text}", icon: "translate" });
    suggestions.push({ label: "Improve writing", promptTemplate: "Improve the writing of this:\n{text}", icon: "edit" });
  }

  const maxSuggestions = 5;
  const truncated = suggestions.slice(0, maxSuggestions);

  const popupX = selectionBounds.x + selectionBounds.width + 8;
  const popupY = selectionBounds.y;

  const boundedX = Math.max(0, Math.min(popupX, screenSize.width - 320));
  const boundedY = Math.max(0, Math.min(popupY, screenSize.height - 200));

  return {
    suggestions: truncated,
    selectedText: text.length > 200 ? text.slice(0, 200) + "..." : text,
    popupX: boundedX,
    popupY: boundedY,
  };
}
