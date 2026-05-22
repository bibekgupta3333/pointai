import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

const POLL_INTERVAL_MS = 500;
const FADE_DELAY_MS = 150;

type DrawerState = {
  html: string;
  visible: boolean;
  drawerPath: string;
  error: string | null;
};

export function useDrawerHtml(): DrawerState {
  const [html, setHtml] = useState("");
  const [visible, setVisible] = useState(false);
  const [drawerPath, setDrawerPath] = useState("");
  const [error, setError] = useState<string | null>(null);
  const lastMtime = useRef(0);
  const fadeTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let interval: number | null = null;

    async function load(path: string) {
      const [mtime, nextHtml] = await Promise.all([
        invoke<number>("check_mtime", { path }),
        invoke<string>("read_file", { path }),
      ]);

      if (cancelled || mtime === lastMtime.current) {
        return;
      }

      lastMtime.current = mtime;
      setVisible(false);

      if (fadeTimer.current) {
        window.clearTimeout(fadeTimer.current);
      }

      fadeTimer.current = window.setTimeout(() => {
        if (!cancelled) {
          setHtml(nextHtml);
          setVisible(true);
        }
      }, FADE_DELAY_MS);
    }

    async function boot() {
      try {
        const homeDir = await invoke<string>("get_home_dir");
        if (cancelled) return;

        const path = `${homeDir}/.pointer/drawer/drawer.html`;
        setDrawerPath(path);
        console.log("[panel] watching", path);

        await load(path);
        interval = window.setInterval(() => {
          load(path).catch((err: unknown) => {
            console.error("[panel] failed to load drawer html", err);
            setError(err instanceof Error ? err.message : String(err));
          });
        }, POLL_INTERVAL_MS);
      } catch (err) {
        console.error("[panel] failed to boot", err);
        setError(err instanceof Error ? err.message : String(err));
      }
    }

    boot();

    return () => {
      cancelled = true;
      if (interval) window.clearInterval(interval);
      if (fadeTimer.current) window.clearTimeout(fadeTimer.current);
    };
  }, []);

  return { html, visible, drawerPath, error };
}
