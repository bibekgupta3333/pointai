import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow, PhysicalSize } from "@tauri-apps/api/window";

interface SuggestionData {
  category: string;
  label: string;
  icon: string;
  promptTemplate: string;
  isEditAction: boolean;
}

interface ShowEvent {
  suggestions: SuggestionData[];
  selectedText?: string;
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
  const [selectedText, setSelectedText] = useState("");
  const [pid, setPid] = useState(0);
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [doneChip, setDoneChip] = useState<string | null>(null);
  const hideTimer = useRef<number | null>(null);
  const debounceTimer = useRef<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const unlistenRef = useRef<(() => void) | null>(null);

  // Auto-resize window to fit content
  const resizeToContent = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    const height = Math.max(60, el.scrollHeight + 4);
    const win = getCurrentWindow();
    win.setSize(new PhysicalSize(420, height)).catch((e) => console.error("[pointer] SuggestionPopup: resize failed", e));
  }, []);

  useEffect(() => {
    console.log("[pointer] SuggestionPopup: mounted");
    const root = document.getElementById("root");
    if (root) root.style.alignItems = "flex-start";
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      // Set up event listener FIRST so we never miss suggestion-show events
      const cleanup = await listen<ShowEvent>("pointer://suggestion-show", (event) => {
        if (cancelled) return;
        console.log("[pointer] SuggestionPopup: received suggestion-show event -> " + (event.payload.suggestions?.length ?? 0) + " suggestions");
        setSuggestions(event.payload.suggestions ?? []);
        setSelectedText(event.payload.selectedText ?? "");
        setActiveChip(null);
        setDoneChip(null);
      });

      if (cancelled) { cleanup(); return; }
      unlistenRef.current = cleanup;

      // Poll for suggestion data (catches data that was set before event listener was ready)
      for (let i = 0; i < 15; i++) {
        if (cancelled) return;
        try {
          const data = await invoke<any>("get_suggestion_data");
          if (data) {
            console.log("[pointer] SuggestionPopup: got data from poll (attempt " + (i + 1) + "/15) -> " + (data.suggestions?.length ?? 0) + " suggestions");
            setSuggestions(data.suggestions ?? []);
            setSelectedText(data.selected_text ?? "");
            setActiveChip(null);
            setDoneChip(null);
            if (hideTimer.current !== null) {
              clearTimeout(hideTimer.current);
              hideTimer.current = null;
            }
            break;
          }
        } catch { /* no data yet */ }
        await new Promise(r => setTimeout(r, 100));
      }

      if (!cancelled) {
        try {
          const p = await invoke<number>("get_frontmost_pid");
          setPid(p);
          console.log("[pointer] SuggestionPopup: got frontmost pid=" + p);
        } catch (e) { console.error("[pointer] SuggestionPopup: get_frontmost_pid failed", e); }
      }
    })();

    return () => {
      cancelled = true;
      unlistenRef.current?.();
      unlistenRef.current = null;
      console.log("[pointer] SuggestionPopup: unmounting");
    };
  }, []);

  // Resize after suggestions/text change
  useEffect(() => {
    if (suggestions.length > 0 || selectedText) {
      requestAnimationFrame(resizeToContent);
    }
  }, [suggestions, selectedText, resizeToContent]);

  const handleAction = useCallback(async (chip: SuggestionData) => {
    console.log("[pointer] SuggestionPopup: chip click -> category=" + chip.category + ", isEdit=" + chip.isEditAction);
    setActiveChip(chip.category);
    try {
      await invoke("execute_suggestion", {
        pid,
        promptTemplate: chip.promptTemplate,
        selectedText,
        isEditAction: chip.isEditAction ?? false,
      });
      console.log("[pointer] SuggestionPopup: execute_suggestion succeeded for " + chip.category);
      setDoneChip(chip.category);
      setTimeout(() => {
        const win = getCurrentWindow();
        win.hide().catch(() => {});
      }, 400);
    } catch (e) {
      console.error("[pointer] SuggestionPopup: execute_suggestion failed", e);
      const win = getCurrentWindow();
      win.hide().catch(() => {});
    }
  }, [pid, selectedText]);

  const handleAskPointer = useCallback(async () => {
    console.log("[pointer] SuggestionPopup: ask pointer clicked");
    try {
      await invoke("execute_suggestion", {
        pid,
        promptTemplate: "",
        selectedText,
        isEditAction: false,
      });
    } catch (e) { console.error("[pointer] SuggestionPopup: execute_suggestion failed", e); }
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

  const hasContent = suggestions.length > 0 || selectedText.length > 0;

  return (
    <motion.div
      className="selection-popup"
      ref={contentRef}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ type: "spring", damping: 25, stiffness: 350, mass: 0.5 }}
    >
      {selectedText && (
        <motion.div
          className="selection-popup__text"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          transition={{ duration: 0.15 }}
        >
          <div className="selection-popup__text-label">Selected text</div>
          <div className="selection-popup__text-body">{selectedText}</div>
        </motion.div>
      )}

      {!hasContent ? (
        <div className="selection-popup__chips">
          <div className="suggestion-chip suggestion-chip--loading">Loading...</div>
        </div>
      ) : (
        <>
          <motion.div className="selection-popup__chips" initial="hidden" animate="visible" variants={{ visible: { transition: { staggerChildren: 0.04 } } }}>
            {suggestions.map((chip) => (
              <motion.div key={chip.category} variants={{ hidden: { opacity: 0, scale: 0.9 }, visible: { opacity: 1, scale: 1 } }}>
                <Chip chip={chip} onAction={handleAction} isActive={activeChip === chip.category} isDone={doneChip === chip.category} />
              </motion.div>
            ))}
          </motion.div>

          {selectedText && (
            <motion.div
              className="selection-popup__footer"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.15 }}
            >
              <button className="selection-popup__ask-btn" onClick={handleAskPointer} type="button">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M8 1C4.14 1 1 4.14 1 8s3.14 7 7 7 7-3.14 7-7-3.14-7-7-7zm0 12c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm1-7H7v4h2V6zm0-2H7v2h2V4z" fill="currentColor" />
                </svg>
                Ask Pointer...
              </button>
            </motion.div>
          )}
        </>
      )}
    </motion.div>
  );
}