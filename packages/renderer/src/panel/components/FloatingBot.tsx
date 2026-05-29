import { useCallback, useEffect, useRef } from "react";

export function FloatingBot() {
  const ref = useRef<HTMLDivElement>(null);
  const lastClick = useRef(0);
  const api = window.electronAPI!;

  useEffect(() => {
    console.log("[pointer] FloatingBot: mounted");
    const el = ref.current;
    if (!el) return;

    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("button")) return;
      api.startDrag().catch(() => {});
    };

    el.addEventListener("mousedown", onDown);
    return () => {
      console.log("[pointer] FloatingBot: unmounting");
      el.removeEventListener("mousedown", onDown);
    };
  }, [api]);

  const handleClick = useCallback(() => {
    const now = Date.now();
    if (now - lastClick.current > 0 && now - lastClick.current < 400) {
      console.log("[pointer] FloatingBot: double-click -> focus_main_panel");
      api.focusMainPanel().catch((e) => console.error("[pointer] FloatingBot: focus failed", e));
    } else {
      console.log("[pointer] FloatingBot: single-click -> focus_main_panel");
      api.focusMainPanel().catch((e) => console.error("[pointer] FloatingBot: focus failed", e));
    }
    lastClick.current = now;
  }, [api]);

  const handleContext = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    console.log("[pointer] FloatingBot: context-menu -> focus_main_panel");
    api.focusMainPanel().catch((e) => console.error("[pointer] FloatingBot: focus failed", e));
  }, [api]);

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
