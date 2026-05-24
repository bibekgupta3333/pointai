import { invoke } from "@tauri-apps/api/core";
import { useCallback, useRef, useState } from "react";

export function useTTS() {
  const [speaking, setSpeaking] = useState(false);
  const speakingRef = useRef(false);

  const speak = useCallback(async (text: string) => {
    try {
      speakingRef.current = true;
      setSpeaking(true);
      await invoke("speak_text", { text });
    } catch {
      // ignore
    }
  }, []);

  const stop = useCallback(async () => {
    try {
      speakingRef.current = false;
      setSpeaking(false);
      await invoke("stop_speaking");
    } catch {
      // ignore
    }
  }, []);

  const toggle = useCallback(
    async (text: string) => {
      if (speakingRef.current) {
        await stop();
      } else {
        await speak(text);
      }
    },
    [speak, stop],
  );

  return { speaking, speak, stop, toggle };
}
