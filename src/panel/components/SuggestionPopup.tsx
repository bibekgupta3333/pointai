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

function Chip({ chip, onAction, isActive, isDone }: { chip: SuggestionData; onAction: (c: SuggestionData) => void; isActive: boolean; isDone: boolean }) {
  let cls = "suggestion-chip";
  if (isActive) cls += " suggestion-chip--shimmer";
  else if (isDone) cls += " suggestion-chip--done";
  return (
    <button className={cls} onClick={() => onAction(chip)} disabled={isActive || isDone} type="button">
      <span className="suggestion-chip__label">{chip.label}</span>
    </button>
  );
}

export function SuggestionPopup() {
  const [suggestions, setSuggestions] = useState<SuggestionData[]>([]);
  const [pid, setPid] = useState(0);
  const [selectedText, setSelectedText] = useState("");
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [doneChip, setDoneChip] = useState<string | null>(null);
  const hideTimer = useRef<number | null>(null);
  const debounceTimer = useRef<number | null>(null);

  useEffect(() => {
    let cleanup: (() => void) | undefined;

    (async () => {
      // Listen for suggestion data from Rust with debounce
      cleanup = await listen<{ suggestions: SuggestionData[] }>("pointer://suggestion-show", (event) => {
        if (debounceTimer.current !== null) {
          clearTimeout(debounceTimer.current);
        }
        debounceTimer.current = window.setTimeout(() => {
          setSuggestions(event.payload.suggestions);
          setActiveChip(null);
          setDoneChip(null);
          if (hideTimer.current !== null) {
            clearTimeout(hideTimer.current);
            hideTimer.current = null;
          }
        }, 200);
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
    setActiveChip(chip.category);
    try {
      await invoke("execute_suggestion", {
        pid,
        promptTemplate: chip.promptTemplate,
        selectedText,
        isEditAction: chip.isEditAction ?? false,
      });
      setDoneChip(chip.category);
      setTimeout(() => {
        const win = getCurrentWindow();
        win.hide().catch(() => {});
      }, 400);
    } catch (e) {
      console.error("[pointer] suggestion failed", e);
      const win = getCurrentWindow();
      win.hide().catch(() => {});
    }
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
          <Chip key={chip.category} chip={chip} onAction={handleAction} isActive={activeChip === chip.category} isDone={doneChip === chip.category} />
        ))
      )}
    </div>
  );
}
