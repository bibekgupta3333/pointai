import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";

interface ClipboardContextPayload {
  text: string;
  timestamp: number;
  truncated: boolean;
}

export function useClipboardContext() {
  const [clipboard, setClipboard] = useState<ClipboardContextPayload | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const dismissedHash = useRef<string | null>(null);
  const unlisten = useRef<UnlistenFn | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function setup() {
      const fn = await listen<ClipboardContextPayload>("clipboard:context", (e) => {
        if (cancelled) return;

        const hash = simpleHash(e.payload.text);
        if (dismissedHash.current === hash) {
          return;
        }

        setDismissed(false);
        setClipboard(e.payload);
      });

      if (!cancelled) {
        unlisten.current = fn;
      }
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

  const dismiss = () => {
    if (clipboard) {
      dismissedHash.current = simpleHash(clipboard.text);
    }
    setDismissed(true);
  };

  return { clipboard, dismissed, dismiss };
}

function simpleHash(s: string): string {
  let hash = 0;
  for (let i = 0; i < s.length; i++) {
    const char = s.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  return hash.toString(36);
}
