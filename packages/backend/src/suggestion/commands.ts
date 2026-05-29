import { computeSuggestions, type SuggestionRequest, type SuggestionResponse } from "./classifier.js";

export interface SuggestionStateData {
  request: SuggestionRequest;
  response: SuggestionResponse;
}

export class SuggestionState {
  private data: SuggestionStateData | null = null;
  private cooldownUntil = 0;

  handleTextSelection(request: SuggestionRequest, screenSize: { width: number; height: number }): SuggestionResponse | null {
    if (Date.now() < this.cooldownUntil) return null;
    const response = computeSuggestions(request, screenSize);
    if (response.suggestions.length > 0) {
      this.data = { request, response };
      this.cooldownUntil = Date.now() + 1000;
    }
    return response;
  }

  async triggerSelectionViaClipboard(): Promise<SuggestionResponse | null> {
    const { exec } = await import("child_process");
    return new Promise((resolve) => {
      exec("pbpaste 2>/dev/null || xclip -o -selection clipboard 2>/dev/null || echo ''", (err, stdout) => {
        if (err) { resolve(null); return; }
        const text = stdout.trim();
        if (!text) { resolve(null); return; }
        const request: SuggestionRequest = {
          pid: 0,
          selectedText: text,
          appName: "",
          selectionBounds: { x: 0, y: 0, width: 0, height: 0 },
        };
        const response = computeSuggestions(request, { width: 1920, height: 1080 });
        if (response.suggestions.length > 0) {
          this.data = { request, response };
        }
        resolve(response);
      });
    });
  }

  getSuggestionData(): SuggestionStateData | null {
    return this.data;
  }

  clear(): void {
    this.data = null;
  }
}

let _instance: SuggestionState | null = null;

export function getSuggestionState(): SuggestionState {
  if (!_instance) _instance = new SuggestionState();
  return _instance;
}
