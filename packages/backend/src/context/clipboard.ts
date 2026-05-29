import { execSync } from "child_process";

const POLL_INTERVAL_MS = 500;

export type ClipboardChangeCallback = (text: string) => void;

export class ClipboardPoller {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private lastText: string = "";
  private callback: ClipboardChangeCallback | null = null;

  start(callback: ClipboardChangeCallback): void {
    this.callback = callback;
    this.lastText = this.readClipboard();
    this.intervalId = setInterval(() => {
      const current = this.readClipboard();
      if (current !== this.lastText) {
        this.lastText = current;
        this.callback?.(current);
      }
    }, POLL_INTERVAL_MS);
  }

  stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.callback = null;
  }

  private readClipboard(): string {
    try {
      return execSync("pbpaste", { encoding: "utf-8", timeout: 2000 }).trim();
    } catch {
      return "";
    }
  }

  get lastKnownText(): string {
    return this.lastText;
  }
}
