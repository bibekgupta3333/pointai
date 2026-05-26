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
  const hideTimer = useRef<number | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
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
  }, [suggestions, selectedText, resizeWindow]);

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
      setTimeout(() => {
        api.hideWindow().catch(() => {});
      }, 400);
    } catch (e) {
      console.error("[pointer] SuggestionPopup: execute_suggestion failed", e);
      api.hideWindow().catch(() => {});
    }
  }, [pid, selectedText, api]);

  const handleAskPointer = useCallback(async () => {
    console.log("[pointer] SuggestionPopup: ask pointer clicked");
    try {
      await api.executeSuggestion({
        pid,
        promptTemplate: "",
        selectedText,
        isEditAction: false,
      });
    } catch (e) { console.error("[pointer] SuggestionPopup: execute_suggestion failed", e); }
    api.hideWindow().catch(() => {});
  }, [pid, selectedText, api]);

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

          {selectedText && (
            <div className="selection-popup__footer">
              <button className="selection-popup__ask-btn" onClick={handleAskPointer} type="button">
                <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
                  <path d="M8 1C4.14 1 1 4.14 1 8s3.14 7 7 7 7-3.14 7-7-3.14-7-7-7zm0 12c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm1-7H7v4h2V6zm0-2H7v2h2V4z" fill="currentColor" />
                </svg>
                Ask Pointer...
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
