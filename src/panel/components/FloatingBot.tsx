import { useCallback, useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";

export function FloatingBot() {
  const win = getCurrentWindow();
  const ref = useRef<HTMLDivElement>(null);
  const lastClick = useRef(0);

  useEffect(() => {
    console.log("[pointer] FloatingBot: mounted");
    const el = ref.current;
    if (!el) return;

    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("button")) return;
      try { win.startDragging(); } catch (e) { console.error("[pointer] FloatingBot: drag failed", e); }
    };

    el.addEventListener("mousedown", onDown);
    return () => {
      console.log("[pointer] FloatingBot: unmounting");
      el.removeEventListener("mousedown", onDown);
    };
  }, [win]);

  const handleClick = useCallback(() => {
    const now = Date.now();
    if (now - lastClick.current > 0 && now - lastClick.current < 400) {
      console.log("[pointer] FloatingBot: double-click -> focus_main_panel");
      invoke("focus_main_panel").catch((e) => console.error("[pointer] FloatingBot: focus failed", e));
    } else {
      console.log("[pointer] FloatingBot: single-click -> focus_main_panel");
      invoke("focus_main_panel").catch((e) => console.error("[pointer] FloatingBot: focus failed", e));
    }
    lastClick.current = now;
  }, []);

  const handleContext = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    console.log("[pointer] FloatingBot: context-menu -> focus_main_panel");
    invoke("focus_main_panel").catch((e) => console.error("[pointer] FloatingBot: focus failed", e));
  }, []);

  return (
    <motion.div
      ref={ref}
      className="floating-bot"
      onClick={handleClick}
      onContextMenu={handleContext}
      title="Pointer — click to open"
      initial={{ scale: 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      whileHover={{ scale: 1.1 }}
      whileTap={{ scale: 0.9 }}
      transition={{ type: "spring", damping: 15, stiffness: 300 }}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="floating-bot__icon">
        <path d="M12 2l2 7h7l-5.5 4 2 7L12 17l-5.5 4 2-7L3 9h7z" />
      </svg>
    </motion.div>
  );
}
