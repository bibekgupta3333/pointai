import { readFileSync, writeFileSync, existsSync } from "fs";
import { AppError } from "./error.js";
import { homeDir, pointerRoot } from "./paths.js";

export type Theme = "dark" | "light" | "system";
export type DockMode = "cursor" | "left" | "right" | "floating";
export type TriggerMode = "hotkey" | "mouseWiggle" | "rightClickHold" | "any";

export interface PrivacySettings {
  redactSensitiveData: boolean;
  sensitivePatterns: string[];
  allowClipboardAccess: boolean;
  allowScreenCapture: boolean;
  anonymizeTelemetry: boolean;
}

export interface AppSettings {
  theme: Theme;
  dockMode: DockMode;
  triggerMode: TriggerMode;
  hotkey: string;
  provider: string;
  model: string;
  privacy: PrivacySettings;
  miniWindowWidth: number;
  miniWindowHeight: number;
  mainWindowWidth: number;
  mainWindowHeight: number;
  opacity: number;
  autoStart: boolean;
  telemetryEnabled: boolean;
  lastVersion: string;
  updatedAt: string | null;
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  dockMode: "cursor",
  triggerMode: "hotkey",
  hotkey: "Alt+Space",
  provider: "anthropic",
  model: "claude-sonnet-4-20250514",
  privacy: {
    redactSensitiveData: true,
    sensitivePatterns: [],
    allowClipboardAccess: true,
    allowScreenCapture: true,
    anonymizeTelemetry: true,
  },
  miniWindowWidth: 180,
  miniWindowHeight: 48,
  mainWindowWidth: 440,
  mainWindowHeight: 600,
  opacity: 0.95,
  autoStart: false,
  telemetryEnabled: false,
  lastVersion: "",
  updatedAt: null,
};

function settingsFilePath(): string {
  const root = pointerRoot();
  return `${root}/settings.json`;
}

let cachedSettings: AppSettings = { ...DEFAULT_SETTINGS };

export function loadSettings(): AppSettings {
  const fp = settingsFilePath();
  if (!existsSync(fp)) {
    writeFileSync(fp, JSON.stringify(cachedSettings, null, 2), "utf-8");
    return cachedSettings;
  }

  try {
    const raw = readFileSync(fp, "utf-8");
    const parsed = JSON.parse(raw);
    cachedSettings = { ...DEFAULT_SETTINGS, ...parsed, privacy: { ...DEFAULT_SETTINGS.privacy, ...(parsed.privacy ?? {}) } };
    return cachedSettings;
  } catch {
    return cachedSettings;
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const merged: AppSettings = {
    ...current,
    ...partial,
    privacy: { ...current.privacy, ...(partial.privacy ?? {}) },
    updatedAt: new Date().toISOString(),
  };
  const fp = settingsFilePath();
  writeFileSync(fp, JSON.stringify(merged, null, 2), "utf-8");
  cachedSettings = merged;
  return merged;
}

export function getDefaultSettings(): AppSettings {
  return { ...DEFAULT_SETTINGS };
}

export function migrateFromLegacy(): boolean {
  const oldPath = `${homeDir()}/.pointer-panel/settings.json`;
  const newPath = settingsFilePath();
  if (existsSync(oldPath) && !existsSync(newPath)) {
    try {
      const raw = readFileSync(oldPath, "utf-8");
      const parsed = JSON.parse(raw);
      saveSettings(parsed);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
