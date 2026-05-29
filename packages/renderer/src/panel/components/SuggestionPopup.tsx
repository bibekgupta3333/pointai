import { useCallback, useEffect, useRef, useState } from "react";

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
  const [customPrompt, setCustomPrompt] = useState("");
  const hideTimer = useRef<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const api = window.electronAPI!;

  const resizeWindow = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    const height = Math.max(60, el.scrollHeight + 4);
    api.setWindowSize(420, height).catch(() => {});
  }, [api]);

  useEffect(() => {
    console.log("[pointer] SuggestionPopup: mounted");
    const root = document.getElementById("root");
    if (root) root.style.alignItems = "flex-start";
  }, []);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      for (let i = 0; i < 15; i++) {
        if (cancelled) return;
        try {
          const data = await api.getSuggestionData();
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

      const cleanup = api.on("pointer://suggestion-show", (...args: any[]) => {
        if (cancelled) return;
        const event = args[0] as ShowEvent;
        if (!event) return;
        console.log("[pointer] SuggestionPopup: received suggestion-show event -> " + (event.suggestions?.length ?? 0) + " suggestions");
        setSuggestions(event.suggestions ?? []);
        setSelectedText(event.selectedText ?? "");
        setActiveChip(null);
        setDoneChip(null);
      });

      if (!cancelled) {
        try {
          const p = await api.getFrontmostPid();
          setPid(p);
          console.log("[pointer] SuggestionPopup: got frontmost pid=" + p);
        } catch (e) { console.error("[pointer] SuggestionPopup: getFrontmostPid failed", e); }
        return cleanup;
      }
    })();

    return () => {
      cancelled = true;
      console.log("[pointer] SuggestionPopup: unmounting");
    };
  }, [api]);

  useEffect(() => {
    if (suggestions.length > 0 || selectedText) {
      requestAnimationFrame(resizeWindow);
    }
  }, [suggestions, selectedText, resizeWindow, customPrompt]);

  const executePrompt = useCallback(async (prompt: string) => {
    console.log("[pointer] SuggestionPopup: custom prompt -> " + prompt);
    setActiveChip("__custom__");
    try {
      await api.executeSuggestion({
        pid,
        promptTemplate: prompt + "\n\n{text}",
        selectedText,
        isEditAction: false,
      });
      setDoneChip("__custom__");
      setTimeout(() => { api.hideWindow().catch(() => {}); }, 400);
    } catch (e) {
      console.error("[pointer] SuggestionPopup: custom prompt failed", e);
      api.hideWindow().catch(() => {});
    }
  }, [pid, selectedText, api]);

  const handleAction = useCallback(async (chip: SuggestionData) => {
    console.log("[pointer] SuggestionPopup: chip click -> category=" + chip.category + ", isEdit=" + chip.isEditAction);
    setActiveChip(chip.category);
    try {
      await api.executeSuggestion({
        pid,
        promptTemplate: chip.promptTemplate,
        selectedText,
        isEditAction: chip.isEditAction ?? false,
      });
      console.log("[pointer] SuggestionPopup: execute_suggestion succeeded for " + chip.category);
      setDoneChip(chip.category);
      setTimeout(() => { api.hideWindow().catch(() => {}); }, 400);
    } catch (e) {
      console.error("[pointer] SuggestionPopup: execute_suggestion failed", e);
      api.hideWindow().catch(() => {});
    }
  }, [pid, selectedText, api]);

  const handleAskPointer = useCallback(async () => {
    if (customPrompt.trim()) {
      await executePrompt(customPrompt.trim());
    } else {
      await executePrompt("Answer this:");
    }
  }, [customPrompt, executePrompt]);

  const handleKey = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAskPointer();
    }
  }, [handleAskPointer]);

  useEffect(() => {
    if (suggestions.length > 0) {
      hideTimer.current = window.setTimeout(() => {
        api.hideWindow().catch(() => {});
      }, 10000);
      return () => {
        if (hideTimer.current !== null) clearTimeout(hideTimer.current);
      };
    }
  }, [suggestions, api]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        api.hideWindow().catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api]);

  // Auto-focus the input when suggestions arrive
  useEffect(() => {
    if (suggestions.length > 0 && inputRef.current) {
      inputRef.current.focus();
    }
  }, [suggestions]);

  const hasContent = suggestions.length > 0 || selectedText.length > 0;

  return (
    <div className="selection-popup" ref={contentRef}>
      {selectedText && (
        <div className="selection-popup__text">
          <div className="selection-popup__text-label">Selected text</div>
          <div className="selection-popup__text-body">{selectedText}</div>
        </div>
      )}

      {!hasContent ? (
        <div className="selection-popup__chips">
          <div className="suggestion-chip suggestion-chip--loading">Loading...</div>
        </div>
      ) : (
        <>
          <div className="selection-popup__chips">
            {suggestions.map((chip) => (
              <Chip key={chip.category} chip={chip} onAction={handleAction} isActive={activeChip === chip.category} isDone={doneChip === chip.category} />
            ))}
          </div>

          {selectedText ? (
            <div className="selection-popup__footer">
              <div className="selection-popup__custom">
                <input
                  ref={inputRef}
                  className="selection-popup__input"
                  type="text"
                  value={customPrompt}
                  onChange={(e) => setCustomPrompt(e.target.value)}
                  onKeyDown={handleKey}
                  placeholder="Ask anything about this..."
                  aria-label="Custom prompt"
                />
                <button
                  className="selection-popup__send-btn"
                  onClick={handleAskPointer}
                  disabled={!customPrompt.trim() && !selectedText}
                  type="button"
                  aria-label="Send"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <line x1="22" y1="2" x2="11" y2="13" />
                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                  </svg>
                </button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
