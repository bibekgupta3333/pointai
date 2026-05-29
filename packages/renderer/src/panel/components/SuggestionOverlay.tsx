import { useCallback, useEffect, useRef, useState } from "react";

interface SuggestionItem {
  category: string;
  label: string;
  icon: string;
  promptTemplate: string;
  isEditAction: boolean;
}

interface SuggestionOverlayProps {
  suggestions: SuggestionItem[];
  selectedText: string;
  onClose: () => void;
}

function Chip({ chip, onAction, isActive, isDone }: { chip: SuggestionItem; onAction: (c: SuggestionItem) => void; isActive: boolean; isDone: boolean }) {
  let cls = "suggestion-chip";
  if (isActive) cls += " suggestion-chip--shimmer";
  else if (isDone) cls += " suggestion-chip--done";
  return (
    <button className={cls} onClick={() => onAction(chip)} disabled={isActive || isDone} type="button">
      <span className="suggestion-chip__label">{chip.label}</span>
    </button>
  );
}

export function SuggestionOverlay({ suggestions, selectedText, onClose }: SuggestionOverlayProps) {
  const [activeChip, setActiveChip] = useState<string | null>(null);
  const [doneChip, setDoneChip] = useState<string | null>(null);
  const [customPrompt, setCustomPrompt] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const api = window.electronAPI!;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Auto-hide after 10s
  useEffect(() => {
    if (suggestions.length === 0) return;
    const timer = setTimeout(onClose, 10000);
    return () => clearTimeout(timer);
  }, [suggestions, onClose]);

  // Escape closes
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const executePrompt = useCallback(async (prompt: string) => {
    setActiveChip("__custom__");
    try {
      const pid = await api.getFrontmostPid().catch(() => 0);
      await api.executeSuggestion({
        pid,
        promptTemplate: prompt + "\n\n{text}",
        selectedText,
        isEditAction: false,
      });
      setDoneChip("__custom__");
      setTimeout(onClose, 400);
    } catch { onClose(); }
  }, [selectedText, api, onClose]);

  const handleAction = useCallback(async (chip: SuggestionItem) => {
    setActiveChip(chip.category);
    try {
      const pid = await api.getFrontmostPid().catch(() => 0);
      await api.executeSuggestion({
        pid,
        promptTemplate: chip.promptTemplate,
        selectedText,
        isEditAction: chip.isEditAction ?? false,
      });
      setDoneChip(chip.category);
      setTimeout(onClose, 400);
    } catch { onClose(); }
  }, [selectedText, api, onClose]);

  const handleSend = useCallback(() => {
    if (customPrompt.trim()) executePrompt(customPrompt.trim());
    else executePrompt("Answer this:");
  }, [customPrompt, executePrompt]);

  if (suggestions.length === 0 && !selectedText) return null;

  return (
    <div className="suggestion-overlay" onClick={onClose}>
      <div className="suggestion-overlay__popup" onClick={(e) => e.stopPropagation()}>
        {selectedText && (
          <div className="selection-popup__text">
            <div className="selection-popup__text-label">Selected text</div>
            <div className="selection-popup__text-body">{selectedText}</div>
          </div>
        )}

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
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleSend(); } }}
                placeholder="Ask anything about this..."
                aria-label="Custom prompt"
              />
              <button
                className="selection-popup__send-btn"
                onClick={handleSend}
                disabled={!customPrompt.trim() && !selectedText}
                type="button"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
