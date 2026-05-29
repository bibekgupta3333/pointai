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
  category: string;
  isEditAction: boolean;
}

export interface SuggestionResponse {
  suggestions: SuggestionItem[];
  selectedText: string;
  popupX: number;
  popupY: number;
}

function makeSuggestion(label: string, promptTemplate: string, icon: string, isEditAction: boolean): SuggestionItem {
  return {
    label,
    promptTemplate,
    icon,
    category: label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/-+$/, ""),
    isEditAction,
  };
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
    suggestions.push(makeSuggestion("Fix this error", "Fix this error:\n{text}", "bug", true));
    suggestions.push(makeSuggestion("Explain this error", "Explain this error:\n{text}", "help", false));
  }

  if (API_KEY_REGEX.test(text) && text.length > 20) {
    suggestions.push(makeSuggestion("Regenerate this key", "This looks like an API key or token. Suggest a replacement:\n{text}", "key", true));
  }

  if (URL_REGEX.test(text)) {
    suggestions.push(makeSuggestion("Open in browser", "Open this URL: {text}", "link", false));
    suggestions.push(makeSuggestion("Summarize link", "Summarize what's at this URL: {text}", "summary", false));
  }

  if (CODE_BLOCK_REGEX.test(text) || (text.includes("{") && text.includes("}")) || text.includes("function") || text.includes("class ")) {
    suggestions.push(makeSuggestion("Refactor this code", "Refactor this code:\n```\n{text}\n```\nImproved version:", "refactor", true));
    suggestions.push(makeSuggestion("Explain this code", "Explain this code:\n```\n{text}\n```", "code", false));
    suggestions.push(makeSuggestion("Add tests", "Write tests for this code:\n```\n{text}\n```", "test", true));
  }

  if (STACK_TRACE_REGEX.test(text) && !suggestions.some((s) => s.label === "Analyze this log")) {
    suggestions.push(makeSuggestion("Analyze this log", "Analyze this log output:\n{text}", "analyze", false));
  }

  if (EMAIL_REGEX.test(text)) {
    suggestions.push(makeSuggestion("Send email", "Compose an email for this address: {text}", "mail", true));
    suggestions.push(makeSuggestion("Explain this email", "Explain this email:\n{text}", "help", false));
  }

  if (TECH_JARGON_REGEX.test(text)) {
    suggestions.push(makeSuggestion("Explain this term", "Explain what this means in simple terms:\n{text}", "book", false));
  }

  if (suggestions.length === 0) {
    suggestions.push(makeSuggestion("Summarize", "Summarize this:\n{text}", "summary", false));
    suggestions.push(makeSuggestion("Explain", "Explain this:\n{text}", "help", false));
    suggestions.push(makeSuggestion("Translate", "Translate this to English:\n{text}", "translate", true));
    suggestions.push(makeSuggestion("Improve writing", "Improve the writing of this:\n{text}", "edit", true));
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
