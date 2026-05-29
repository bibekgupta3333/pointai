import { writeFileSync, readFileSync, existsSync, readdirSync, unlinkSync, rmSync, mkdirSync } from "fs";
import { join } from "path";
import { StorageLayout } from "../storage.js";
import { AppError } from "../error.js";

export type CaptureMode = "text" | "region" | "clipboard" | "manual";
export type SessionStatus = "active" | "complete" | "cancelled" | "failed";
export type CaptureSource = "selection" | "clipboard" | "region" | "manual";
export type MessageRole = "user" | "assistant" | "system";

export interface CapturedContext {
  mode: CaptureMode;
  activeApp: string;
  bundleId: string;
  cursorX: number;
  cursorY: number;
  selectedText: string;
  regionPath: string | null;
  source: CaptureSource;
  capturedAt: number;
}

export interface SessionMessage {
  role: MessageRole;
  content: string;
  timestamp: number;
}

export interface Session {
  id: string;
  mode: CaptureMode;
  provider: string;
  status: SessionStatus;
  context: CapturedContext;
  messages: SessionMessage[];
  createdAt: number;
  updatedAt: number;
}

export interface SessionSummary {
  id: string;
  mode: CaptureMode;
  provider: string;
  status: SessionStatus;
  preview: string;
  createdAt: number;
}

const PREVIEW_LEN = 120;
const INDEX_MAX = 50;

export function generateId(): string {
  return `ses_${Date.now()}`;
}

export function nowSecs(): number {
  return Math.floor(Date.now() / 1000);
}

export function computePreview(session: Session): string {
  for (const msg of session.messages) {
    if (msg.role === "user") {
      const trimmed = msg.content.trim();
      if (trimmed) {
        const preview = trimmed.slice(0, PREVIEW_LEN);
        return trimmed.length > PREVIEW_LEN ? `${preview}...` : preview;
      }
    }
  }
  for (const msg of session.messages) {
    if (msg.role === "assistant") {
      const trimmed = msg.content.trim();
      if (trimmed) {
        const preview = trimmed.slice(0, PREVIEW_LEN);
        return trimmed.length > PREVIEW_LEN ? `${preview}...` : preview;
      }
    }
  }
  return "";
}

export function toSummary(session: Session): SessionSummary {
  return {
    id: session.id,
    mode: session.mode,
    provider: session.provider,
    status: session.status,
    preview: computePreview(session),
    createdAt: session.createdAt,
  };
}

function writeAtomic(path: string, content: string): void {
  const tmp = path.replace(/\.json$/, ".tmp");
  writeFileSync(tmp, content, "utf-8");
  writeFileSync(path, content, "utf-8");
  try { unlinkSync(tmp); } catch { /* ignore */ }
}

function loadIndex(storage: StorageLayout): SessionSummary[] {
  const path = storage.sessionIndexFile();
  if (!existsSync(path)) return [];
  try {
    const raw = readFileSync(path, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function saveIndex(storage: StorageLayout, entries: SessionSummary[]): void {
  const json = JSON.stringify(entries, null, 2);
  writeAtomic(storage.sessionIndexFile(), json);
}

function updateIndex(storage: StorageLayout, session: Session): void {
  const summary = toSummary(session);
  const entries = loadIndex(storage).filter((e) => e.id !== session.id);
  entries.unshift(summary);
  entries.splice(INDEX_MAX);
  saveIndex(storage, entries);
}

function rebuildIndex(storage: StorageLayout): SessionSummary[] {
  const dir = storage.sessionsDir();
  if (!existsSync(dir)) return [];

  const summaries: SessionSummary[] = [];
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith(".json") || entry === "index.json") continue;
    if (!entry.startsWith("ses_")) continue;
    const fp = join(dir, entry);
    try {
      const raw = readFileSync(fp, "utf-8");
      const s = JSON.parse(raw) as Session;
      summaries.push(toSummary(s));
    } catch { /* skip corrupt */ }
  }

  summaries.sort((a, b) => b.createdAt - a.createdAt);
  summaries.splice(INDEX_MAX);
  saveIndex(storage, summaries);
  return summaries;
}

export function saveSession(storage: StorageLayout, session: Session): void {
  const path = storage.sessionFile(session.id);
  const json = JSON.stringify(session, null, 2);
  writeAtomic(path, json);
  updateIndex(storage, session);
}

export function loadSession(storage: StorageLayout, id: string): Session {
  const path = storage.sessionFile(id);
  if (!existsSync(path)) {
    throw new AppError({ code: "SESSION_NOT_FOUND", message: `Session ${id} not found`, recoverable: true });
  }
  try {
    const raw = readFileSync(path, "utf-8");
    return JSON.parse(raw) as Session;
  } catch {
    throw new AppError({ code: "SESSION_CORRUPT", message: `Session file ${id} is corrupted`, recoverable: false });
  }
}

export function loadLastSession(storage: StorageLayout): Session {
  let entries = loadIndex(storage) as SessionSummary[];
  if (entries.length === 0) {
    entries = rebuildIndex(storage);
  }
  if (entries.length === 0) {
    throw new AppError({ code: "SESSION_NOT_FOUND", message: "No sessions found", recoverable: true });
  }
  return loadSession(storage, entries[0].id);
}

export function listSessions(storage: StorageLayout, limit?: number): SessionSummary[] {
  const max = limit ?? INDEX_MAX;
  let entries = loadIndex(storage);
  if (entries.length === 0) {
    entries = rebuildIndex(storage);
  }
  return entries.slice(0, max);
}

export function clearHistory(storage: StorageLayout, scope: string): void {
  const dirs: string[] = [];
  switch (scope) {
    case "sessions":
      dirs.push(storage.sessionsDir());
      break;
    case "captures":
      dirs.push(storage.capturesDir());
      break;
    case "logs":
      dirs.push(storage.logsDir());
      break;
    case "all":
      dirs.push(storage.sessionsDir(), storage.capturesDir(), storage.logsDir());
      break;
    default:
      throw new AppError({ code: "INVALID_SCOPE", message: "Scope must be one of: sessions, captures, logs, all", recoverable: true });
  }

  for (const dir of dirs) {
    if (existsSync(dir)) {
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
    }
  }
}

export { truncateMessages, truncateSession } from "./truncate.js";
export type { TruncateOptions } from "./truncate.js";
