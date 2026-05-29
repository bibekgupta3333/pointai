import { describe, it, expect, beforeEach } from "vitest";
import { WindowManager, MAIN_W, MAIN_H } from "./window-manager.js";
import type { WindowManagerDelegate } from "./window-manager.js";

function makeDelegate(overrides: Partial<WindowManagerDelegate> = {}): WindowManagerDelegate {
  const state = { x: 0, y: 0, w: MAIN_W, h: MAIN_H };
  return {
    getCursorPoint: () => ({ x: 500, y: 400 }),
    getDisplays: () => [
      {
        bounds: { x: 0, y: 0, width: 1920, height: 1080 },
        workArea: { x: 0, y: 25, width: 1920, height: 1055 },
      },
    ],
    setPosition: (x: number, y: number) => { state.x = x; state.y = y; },
    getPosition: () => ({ x: state.x, y: state.y }),
    getSize: () => ({ width: state.w, height: state.h }),
    setSize: (w: number, h: number) => { state.w = w; state.h = h; },
    isVisible: () => true,
    isMini: () => false,
    ...overrides,
  };
}

describe("WindowManager", () => {
  let delegate: WindowManagerDelegate;
  let wm: WindowManager;

  beforeEach(() => {
    delegate = makeDelegate();
    wm = new WindowManager(delegate);
  });

  describe("applyDockPosition", () => {
    it("positions at cursor when mode is cursor", () => {
      wm.setDockMode("cursor");
      wm.applyDockPosition();
      const pos = delegate.getPosition();
      expect(pos.x).toBeGreaterThanOrEqual(0);
      expect(pos.y).toBeGreaterThanOrEqual(0);
    });

    it("positions on the left when mode is left", () => {
      wm.setDockMode("left");
      wm.applyDockPosition();
      const pos = delegate.getPosition();
      expect(pos.x).toBe(8);
    });

    it("positions on the right when mode is right", () => {
      wm.setDockMode("right");
      wm.applyDockPosition();
      const pos = delegate.getPosition();
      expect(pos.x).toBe(1920 - MAIN_W - 8);
    });

    it("positions floating at top-right", () => {
      wm.setDockMode("floating");
      wm.applyDockPosition();
      const pos = delegate.getPosition();
      expect(pos.x).toBe(1920 - MAIN_W - 16);
      expect(pos.y).toBe(25 + 48);
    });

    it("clamps cursor position near right edge", () => {
      delegate = makeDelegate({ getCursorPoint: () => ({ x: 1900, y: 400 }) });
      wm = new WindowManager(delegate);
      wm.setDockMode("cursor");
      wm.applyDockPosition();
      const pos = delegate.getPosition();
      expect(pos.x + MAIN_W).toBeLessThanOrEqual(1920);
    });

    it("handles multi-display layout", () => {
      delegate = makeDelegate({
        getCursorPoint: () => ({ x: 2000, y: 500 }),
        getDisplays: () => [
          { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 25, width: 1920, height: 1055 } },
          { bounds: { x: 1920, y: 0, width: 1920, height: 1080 }, workArea: { x: 1920, y: 25, width: 1920, height: 1055 } },
        ],
      });
      wm = new WindowManager(delegate);
      wm.setDockMode("left");
      wm.applyDockPosition();
      const pos = delegate.getPosition();
      expect(pos.x).toBe(1920 + 8);
    });
  });

  describe("computePopupPosition", () => {
    it("places popup near cursor by default", () => {
      const pos = wm.computePopupPosition();
      expect(pos.x).toBe(500 + 10);
      expect(pos.y).toBe(400 + 10);
    });

    it("flips popup left when cursor near right edge", () => {
      delegate = makeDelegate({ getCursorPoint: () => ({ x: 1900, y: 400 }) });
      wm = new WindowManager(delegate);
      const pos = wm.computePopupPosition(320, 200, 10, 10);
      expect(pos.x + 320).toBeLessThanOrEqual(1920);
    });

    it("flips popup up when cursor near bottom edge", () => {
      delegate = makeDelegate({ getCursorPoint: () => ({ x: 500, y: 1000 }) });
      wm = new WindowManager(delegate);
      const pos = wm.computePopupPosition(320, 200, 10, 10);
      expect(pos.y + 200).toBeLessThanOrEqual(1080);
    });

    it("clamps popup to work area bounds", () => {
      delegate = makeDelegate({ getCursorPoint: () => ({ x: -100, y: -100 }) });
      wm = new WindowManager(delegate);
      const pos = wm.computePopupPosition();
      expect(pos.x).toBeGreaterThanOrEqual(0);
      expect(pos.y).toBeGreaterThanOrEqual(0);
    });

    it("returns integer coordinates", () => {
      delegate = makeDelegate({ getCursorPoint: () => ({ x: 500.7, y: 400.3 }) });
      wm = new WindowManager(delegate);
      const pos = wm.computePopupPosition();
      expect(Number.isInteger(pos.x)).toBe(true);
      expect(Number.isInteger(pos.y)).toBe(true);
    });
  });

  describe("computeToastPosition", () => {
    it("centers toast above cursor", () => {
      const pos = wm.computeToastPosition(200, 36);
      expect(pos.x).toBe(500 - 100);
      expect(pos.y).toBe(400 - 36 - 20);
    });
  });

  describe("ensureVisible", () => {
    it("does nothing when window is already on a display", () => {
      delegate.setPosition(100, 100);
      wm.ensureVisible();
      const pos = delegate.getPosition();
      expect(pos.x).toBe(100);
      expect(pos.y).toBe(100);
    });

    it("clamps position to work area", () => {
      delegate.setPosition(-100, -100);
      wm.ensureVisible();
      const pos = delegate.getPosition();
      expect(pos.x).toBeGreaterThanOrEqual(0);
      expect(pos.y).toBeGreaterThanOrEqual(25);
    });
  });

  describe("saveWindowState", () => {
    it("saves position and dock mode", () => {
      delegate.setPosition(100, 200);
      wm.setDockMode("left");
      const state = wm.saveWindowState();
      expect(state.x).toBe(100);
      expect(state.y).toBe(200);
      expect(state.dockMode).toBe("left");
      expect(state.savedAt).toBeGreaterThan(0);
    });
  });
});
