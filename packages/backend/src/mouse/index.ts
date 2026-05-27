export interface MousePosition {
  x: number;
  y: number;
}

export type MouseEventCallback = (pos: MousePosition) => void;

export class MouseMonitor {
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private callbacks: MouseEventCallback[] = [];
  private lastPos: MousePosition | null = null;
  private running = false;

  start(frequencyHz = 30): void {
    if (this.running) return;
    this.running = true;
    const intervalMs = Math.round(1000 / frequencyHz);

    this.pollTimer = setInterval(async () => {
      if (!this.running) return;
      try {
        const robot = await import("robotjs");
        const pos = robot.getMousePos();
        const current: MousePosition = { x: pos.x, y: pos.y };
        if (!this.lastPos || current.x !== this.lastPos.x || current.y !== this.lastPos.y) {
          this.lastPos = current;
          for (const cb of this.callbacks) {
            try { cb(current); } catch { /* per-callback isolation */ }
          }
        }
      } catch { /* robotjs unavailable */ }
    }, intervalMs);
  }

  stop(): void {
    this.running = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.lastPos = null;
  }

  onMove(cb: MouseEventCallback): () => void {
    this.callbacks.push(cb);
    return () => {
      this.callbacks = this.callbacks.filter((c) => c !== cb);
    };
  }

  get isRunning(): boolean {
    return this.running;
  }

  get currentPosition(): MousePosition | null {
    return this.lastPos;
  }
}

let _instance: MouseMonitor | null = null;

export function getMouseMonitor(): MouseMonitor {
  if (!_instance) _instance = new MouseMonitor();
  return _instance;
}
