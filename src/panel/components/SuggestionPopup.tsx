import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

interface SuggestionData {
  category: string;
  label: string;
  icon: string;
  promptTemplate: string;
  isEditAction: boolean;
}

function Chip({ chip, onAction }: { chip: SuggestionData; onAction: (c: SuggestionData) => void }) {
  return (
    <button className="suggestion-chip" onClick={() => onAction(chip)} type="button">
      <span className="suggestion-chip__label">{chip.label}</span>
    </button>
  );
}

export function SuggestionPopup() {
  const [suggestions, setSuggestions] = useState<SuggestionData[]>([]);
  const [pid, setPid] = useState(0);
  const [selectedText, setSelectedText] = useState("");
  const hideTimer = useRef<number | null>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    (async () => {
      // Listen for suggestion data from Rust
      cleanup = await listen<{ suggestions: SuggestionData[] }>("pointer://suggestion-show", (event) => {
        setSuggestions(event.payload.suggestions);
        if (hideTimer.current !== null) {
          clearTimeout(hideTimer.current);
          hideTimer.current = null;
        }
      });

      // Fetch initial data
      try {
        const p = await invoke<number>("get_frontmost_pid");
        setPid(p);
      } catch { /* ignore */ }

      try {
        if (pid > 0) {
          const text = await invoke<string | null>("get_selected_text_cmd", { pid });
          if (text) setSelectedText(text);
        }
      } catch { /* ignore */ }
    })();

    return () => { cleanup?.(); };
  }, []);

  const handleAction = useCallback(async (chip: SuggestionData) => {
    try {
      await invoke("execute_suggestion", {
        pid,
        promptTemplate: chip.promptTemplate,
        selectedText,
        isEditAction: chip.isEditAction ?? false,
      });
    } catch (e) {
      console.error("[pointer] suggestion failed", e);
    }
    const win = getCurrentWindow();
    win.hide().catch(() => {});
  }, [pid, selectedText]);

  // Auto-hide after 10s if no interaction
  useEffect(() => {
    if (suggestions.length > 0) {
      hideTimer.current = window.setTimeout(() => {
        const win = getCurrentWindow();
        win.hide().catch(() => {});
      }, 10000);
      return () => {
        if (hideTimer.current !== null) clearTimeout(hideTimer.current);
      };
    }
  }, [suggestions]);

  // Esc to hide
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const win = getCurrentWindow();
        win.hide().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="suggestion-popup">
      {suggestions.length === 0 ? (
        <div className="suggestion-chip suggestion-chip--loading">Loading...</div>
      ) : (
        suggestions.map((chip) => (
          <Chip key={chip.category} chip={chip} onAction={handleAction} />
        ))
      )}
    </div>
  );
}
