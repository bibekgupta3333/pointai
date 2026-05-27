import { createAccessibilityProvider, type AccessibilityProvider, type AccessibilityEvent } from "./index.js";

export class AccessibilityState {
  provider: AccessibilityProvider;
  running = false;
  private eventChannel: ((event: AccessibilityEvent) => void) | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lastText = "";
  private lastPid = 0;

  constructor() {
    this.provider = createAccessibilityProvider();
  }

  async start(handle: (event: AccessibilityEvent) => void): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.eventChannel = handle;
    this.lastText = "";
    this.lastPid = 0;

    try {
      await this.provider.startMonitoring();
    } catch { /* non-critical */ }

    this.pollTimer = setInterval(async () => {
      if (!this.running) return;
      try {
        const pid = await this.provider.getFrontmostPid();
        const text = await this.provider.getSelectedText(pid);
        if (text && text !== this.lastText) {
          this.lastText = text;
          this.lastPid = pid;
          const bounds = await this.provider.getSelectionBounds(pid);
          const event: AccessibilityEvent = {
            type: "selection-changed",
            pid,
            text,
            bounds,
          };
          this.eventChannel?.(event);
        }
        if (pid !== this.lastPid && this.lastPid !== 0) {
          this.lastPid = pid;
          this.eventChannel?.({ type: "focus-changed", pid, appName: String(pid) });
        }
      } catch { /* poll cycle failed silently */ }
    }, 300);
  }

  stop(): void {
    this.running = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.provider.stopMonitoring();
    this.eventChannel = null;
  }
}
