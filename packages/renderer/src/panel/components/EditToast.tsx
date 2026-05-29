import { useEffect, useState } from "react";

interface ToastPayload {
  message: string;
}

export function EditToast() {
  const [message, setMessage] = useState<string | null>(null);
  const api = window.electronAPI!;

  useEffect(() => {
    console.log("[pointer] EditToast: mounted");
    const cleanup = api.on("pointer://edit-toast", (...args: any[]) => {
      const event = args[0] as ToastPayload;
      if (!event) return;
      console.log("[pointer] EditToast: received -> " + event.message);
      setMessage(event.message);
      setTimeout(() => {
        api.hideWindow().catch(() => {});
      }, 2000);
    });

    return () => {
      console.log("[pointer] EditToast: unmounting");
      cleanup();
    };
  }, [api]);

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
