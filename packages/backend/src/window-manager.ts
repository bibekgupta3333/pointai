export type DockMode = "cursor" | "left" | "right" | "floating";

export interface WindowManagerDelegate {
  getCursorPoint(): { x: number; y: number };
  getDisplays(): Array<{
    bounds: { x: number; y: number; width: number; height: number };
    workArea: { x: number; y: number; width: number; height: number };
  }>;
  setPosition(x: number, y: number): void;
  getPosition(): { x: number; y: number };
  getSize(): { width: number; height: number };
  setSize(w: number, h: number): void;
  isVisible(): boolean;
  isMini(): boolean;
}

export const MAIN_W = 440;
export const MAIN_H = 600;
export const MINI_W = 180;
export const MINI_H = 48;
const SUGGESTION_W = 320;
const SUGGESTION_H = 200;
const TOAST_W = 200;
const TOAST_H = 36;

export class WindowManager {
  private delegate: WindowManagerDelegate;
  private dockMode: DockMode = "cursor";

  constructor(delegate: WindowManagerDelegate) {
    this.delegate = delegate;
  }

  setDockMode(mode: DockMode): void {
    this.dockMode = mode;
  }

  applyDockPosition(): void {
    const cursor = this.delegate.getCursorPoint();
    const displays = this.delegate.getDisplays();
    const display = displays.find(
      (d) =>
        cursor.x >= d.bounds.x &&
        cursor.x <= d.bounds.x + d.bounds.width &&
        cursor.y >= d.bounds.y &&
        cursor.y <= d.bounds.y + d.bounds.height
    ) ?? displays[0];

    const { x: dx, y: dy, width: dw, height: dh } = display.workArea;
    const ww = MAIN_W;
    const wh = MAIN_H;
    let wx: number, wy: number;

    switch (this.dockMode) {
      case "left":
        wx = dx + 8;
        wy = dy + Math.round((dh - wh) / 2);
        break;
      case "right":
        wx = dx + dw - ww - 8;
        wy = dy + Math.round((dh - wh) / 2);
        break;
      case "cursor": {
        const offsetX = cursor.x + 20 > dx + dw ? cursor.x - ww - 20 : cursor.x + 20;
        wx = Math.max(dx, Math.min(offsetX, dx + dw - ww));
        wy = Math.max(dy, Math.min(cursor.y, dy + dh - wh));
        break;
      }
      case "floating":
      default: {
        wx = dx + dw - ww - 16;
        wy = dy + 48;
        break;
      }
    }

    this.delegate.setPosition(wx, wy);
  }

  ensureVisible(): void {
    const cursor = this.delegate.getCursorPoint();
    const displays = this.delegate.getDisplays();
    const display = displays.find(
      (d) =>
        cursor.x >= d.bounds.x &&
        cursor.x <= d.bounds.x + d.bounds.width &&
        cursor.y >= d.bounds.y &&
        cursor.y <= d.bounds.y + d.bounds.height
    );

    if (!display) return;
    const pos = this.delegate.getPosition();
    const size = this.delegate.getSize();
    const { x: dx, y: dy, width: dw, height: dh } = display.workArea;
    const wx = Math.max(dx, Math.min(pos.x, dx + dw - size.width));
    const wy = Math.max(dy, Math.min(pos.y, dy + dh - size.height));
    this.delegate.setPosition(wx, wy);
  }

  computePopupPosition(
    popupW = SUGGESTION_W,
    popupH = SUGGESTION_H,
    offsetX = 10,
    offsetY = 10,
  ): { x: number; y: number } {
    const cursor = this.delegate.getCursorPoint();
    const displays = this.delegate.getDisplays();
    const display = displays.find(
      (d) =>
        cursor.x >= d.bounds.x &&
        cursor.x <= d.bounds.x + d.bounds.width &&
        cursor.y >= d.bounds.y &&
        cursor.y <= d.bounds.y + d.bounds.height
    ) ?? displays[0];

    const { x: dx, y: dy, width: dw, height: dh } = display.workArea;
    let px = cursor.x + offsetX;
    let py = cursor.y + offsetY;

    if (px + popupW > dx + dw) px = cursor.x - popupW - offsetX;
    if (py + popupH > dy + dh) py = cursor.y - popupH - offsetY;
    px = Math.max(dx, px);
    py = Math.max(dy, py);

    return { x: Math.round(px), y: Math.round(py) };
  }

  computeToastPosition(toastW = TOAST_W, toastH = TOAST_H): { x: number; y: number } {
    const cursor = this.delegate.getCursorPoint();
    return {
      x: Math.round(cursor.x - toastW / 2),
      y: Math.round(cursor.y - toastH - 20),
    };
  }

  saveWindowState(): Record<string, unknown> {
    const pos = this.delegate.getPosition();
    return {
      x: pos.x,
      y: pos.y,
      dockMode: this.dockMode,
      savedAt: Date.now(),
    };
  }
}
