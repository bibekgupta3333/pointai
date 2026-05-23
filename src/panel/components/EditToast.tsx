import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";

interface ToastPayload {
  message: string;
}

export function EditToast() {
  const [message, setMessage] = useState<string | null>(null);
  const win = getCurrentWindow();

  useEffect(() => {
    console.log("[pointer] EditToast: mounted");
    let cleanup: (() => void) | undefined;

    (async () => {
      cleanup = await listen<ToastPayload>("pointer://edit-toast", (event) => {
        console.log("[pointer] EditToast: received -> " + event.payload.message);
        setMessage(event.payload.message);
        setTimeout(() => {
          win.hide().catch(() => {});
        }, 2000);
      });
    })();

    return () => {
      console.log("[pointer] EditToast: unmounting");
      cleanup?.();
    };
  }, [win]);

  if (!message) return null;

  return (
    <div className="edit-toast">
      <svg className="edit-toast__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="20 6 9 17 4 12" />
      </svg>
      {message}
    </div>
  );
}