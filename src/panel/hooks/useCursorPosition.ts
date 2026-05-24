import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";

interface CursorPosition {
  x: number;
  y: number;
}

export function useCursorPosition() {
  const [pos, setPos] = useState<CursorPosition>({ x: 0, y: 0 });
  const [positions, setPositions] = useState<CursorPosition[]>([]);
  const unlisten = useRef<UnlistenFn | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function setup() {
      const fn = await listen<CursorPosition>("cursor:position", (e) => {
        if (cancelled) return;
        setPos({ x: e.payload.x, y: e.payload.y });
        setPositions((prev) => {
          const next = [...prev, { x: e.payload.x, y: e.payload.y }];
          if (next.length > 15) next.splice(0, next.length - 15);
          return next;
        });
      });
      if (!cancelled) unlisten.current = fn;
    }

    setup();

    return () => {
      cancelled = true;
      if (unlisten.current) {
        unlisten.current();
        unlisten.current = null;
      }
    };
  }, []);

  return { pos, positions };
}
