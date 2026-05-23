import { useCallback, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export function FloatingBot() {
  const win = getCurrentWindow();
  const ref = useRef<HTMLDivElement>(null);
  const lastClick = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("button")) return;
      try { win.startDragging(); } catch { /* fall through */ }
    };

    el.addEventListener("mousedown", onDown);
    return () => el.removeEventListener("mousedown", onDown);
  }, [win]);

  const handleClick = useCallback(() => {
    const now = Date.now();
    if (now - lastClick.current > 0 && now - lastClick.current < 400) {
      // Double-click: focus panel (future: open quick chat)
      invoke("focus_main_panel").catch(() => {});
    } else {
      // Single-click: focus panel
      invoke("focus_main_panel").catch(() => {});
    }
    lastClick.current = now;
  }, []);

  const handleContext = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    // Right-click: hide bot
    win.hide().catch(() => {});
  }, [win]);

  return (
    <div
      ref={ref}
      className="floating-bot"
      onClick={handleClick}
      onContextMenu={handleContext}
      title="Pointer — click to open"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="floating-bot__icon">
        <path d="M12 2l2 7h7l-5.5 4 2 7L12 17l-5.5 4 2-7L3 9h7z" />
      </svg>
    </div>
  );
}
