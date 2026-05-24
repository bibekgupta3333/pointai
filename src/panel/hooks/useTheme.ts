import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useRef, useState } from "react";

type Theme = "dark" | "light" | "system";

interface AppInit {
  settings: {
    theme: Theme;
  };
}

function resolveTheme(theme: Theme): "dark" | "light" {
  if (theme === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return theme;
}

function applyTheme(resolved: "dark" | "light") {
  const root = document.documentElement;

  if (resolved === "light") {
    root.style.setProperty("--bg", "#ffffff");
    root.style.setProperty("--surface", "#f5f5f7");
    root.style.setProperty("--text", "#1d1d1f");
    root.style.setProperty("--text-secondary", "#6e6e73");
    root.style.setProperty("--text-tertiary", "#86868b");
    root.style.setProperty("--border", "#d2d2d7");
    root.style.setProperty("--border-light", "#e5e5ea");
    root.style.setProperty("--accent", "#0071e3");
    root.style.setProperty("--accent-subtle", "rgba(0, 113, 227, 0.1)");
    root.style.setProperty("--danger", "#ff3b30");
    root.style.setProperty("--danger-subtle", "rgba(255, 59, 48, 0.08)");
    root.style.setProperty("--user-bubble", "#0071e3");
    root.style.setProperty("--user-text", "#ffffff");
    root.style.setProperty("--assistant-bubble", "rgba(0, 0, 0, 0.05)");
    root.style.colorScheme = "light";
  } else {
    root.style.removeProperty("--bg");
    root.style.removeProperty("--surface");
    root.style.removeProperty("--text");
    root.style.removeProperty("--text-secondary");
    root.style.removeProperty("--text-tertiary");
    root.style.removeProperty("--border");
    root.style.removeProperty("--border-light");
    root.style.removeProperty("--accent");
    root.style.removeProperty("--accent-subtle");
    root.style.removeProperty("--danger");
    root.style.removeProperty("--danger-subtle");
    root.style.removeProperty("--user-bubble");
    root.style.removeProperty("--user-text");
    root.style.removeProperty("--assistant-bubble");
    root.style.colorScheme = "dark";
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>("dark");
  const unlistenRef = useRef<(() => void) | null>(null);
  const cancelledRef = useRef(false);
  const isMain = !new URLSearchParams(window.location.search).get("mode");

  useEffect(() => {
    if (!isMain) return;
    cancelledRef.current = false;

    (async () => {
      try {
        const init = await invoke<AppInit>("initialize_app");
        if (!cancelledRef.current) setTheme(init.settings.theme);
      } catch {
        // use default
      }
      if (cancelledRef.current) return;
      const unlisten = await listen<{ theme: Theme }>("pointer://theme-change", (event) => {
        if (!cancelledRef.current) setTheme(event.payload.theme);
      });
      unlistenRef.current = unlisten;
      if (cancelledRef.current) { unlisten(); unlistenRef.current = null; }
    })();

    return () => {
      cancelledRef.current = true;
      unlistenRef.current?.();
      unlistenRef.current = null;
    };
  }, [isMain]);

  useEffect(() => {
    function apply() {
      applyTheme(resolveTheme(theme));
    }

    apply();

    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => apply();
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [theme]);
}
