import { useEffect, useRef } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { SessionStatus } from "../state";

interface HeaderProps {
  provider: string | null;
  status: SessionStatus;
  onReset?: () => void;
}

function TrafficDot({ onClick, color, icon, label }: {
  onClick: () => void;
  color: string;
  icon: string;
  label: string;
}) {
  return (
    <button
      className="traffic-light"
      onClick={onClick}
      title={label}
      type="button"
      aria-label={label}
      style={{
        background: color,
        width: 12,
        height: 12,
        borderRadius: "50%",
        border: "0.5px solid rgba(0,0,0,0.1)",
        cursor: "pointer",
        padding: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg className="traffic-icon" width="6" height="6" viewBox="0 0 6 6" fill="none">
        <path d={icon} stroke="rgba(0,0,0,0.5)" strokeWidth="0.7" strokeLinecap="round" />
      </svg>
    </button>
  );
}

export function Header({ provider, status, onReset }: HeaderProps) {
  const win = getCurrentWindow();
  const headerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (
        target.closest(".chat-header__traffic") ||
        target.closest(".chat-header__btn") ||
        target.closest(".chat-header__provider") ||
        target.closest(".traffic-light") ||
        target.closest("button")
      ) {
        return;
      }
      try {
        win.startDragging();
      } catch {
        /* startDragging not available — drag via CSS instead */
      }
    };

    el.addEventListener("mousedown", onDown);
    return () => el.removeEventListener("mousedown", onDown);
  }, [win]);

  return (
    <div className="chat-header" ref={headerRef}>
      <div className="chat-header__traffic">
        <TrafficDot onClick={() => win.close()} color="rgba(255,95,87,0.9)" icon="M1.5 1.5l3 3M4.5 1.5l-3 3" label="Close" />
        <TrafficDot onClick={() => win.minimize()} color="rgba(255,189,46,0.9)" icon="M1 3h4" label="Minimize" />
        <TrafficDot onClick={() => win.toggleMaximize()} color="rgba(39,201,63,0.9)" icon="M1 1h4v4H1z" label="Zoom" />
      </div>
      <div className="chat-header__brand">Pointer</div>
      <div className="chat-header__right">
        {provider ? <span className="chat-header__provider">{provider}</span> : null}
        {onReset && status !== "idle" ? (
          <button className="chat-header__btn" onClick={onReset} title="New chat" type="button">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <polyline points="23 4 23 10 17 10" />
              <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
            </svg>
          </button>
        ) : null}
      </div>
    </div>
  );
}
