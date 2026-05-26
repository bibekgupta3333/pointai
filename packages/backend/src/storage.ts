import { mkdirSync, existsSync, readFileSync, writeFileSync, readdirSync } from "fs";
import { join, resolve } from "path";
import { pointerRoot } from "./paths.js";

export interface SessionIndexEntry {
  id: string;
  provider: string;
  model: string;
  createdAt: number;
  messageCount: number;
  preview: string;
}

export class StorageLayout {
  private root: string;

  constructor(root?: string) {
    this.root = root ?? pointerRoot();
  }

  rootDir(): string {
    return this.root;
  }

  sessionsDir(): string {
    return join(this.root, "sessions");
  }

  sessionFile(id: string): string {
    return join(this.sessionsDir(), `${id}.json`);
  }

  sessionIndexFile(): string {
    return join(this.sessionsDir(), "index.json");
  }

  capturesDir(): string {
    return join(this.root, "captures");
  }

  logsDir(): string {
    return join(this.root, "logs");
  }

  settingsFile(): string {
    return join(this.root, "settings.json");
  }

  drawerDir(): string {
    return join(this.root, "drawer");
  }

  ensureDirs(): void {
    for (const dir of [
      this.root,
      this.sessionsDir(),
      this.capturesDir(),
      this.logsDir(),
      this.drawerDir(),
    ]) {
      if (!existsSync(dir)) {
        mkdirSync(dir, { recursive: true });
      }
    }
  }

  readSessionIndex(): SessionIndexEntry[] {
    const fp = this.sessionIndexFile();
    if (!existsSync(fp)) return [];
    try {
      const raw = readFileSync(fp, "utf-8");
      return JSON.parse(raw);
    } catch {
      return [];
    }
  }

  writeSessionIndex(entries: SessionIndexEntry[]): void {
    writeFileSync(this.sessionIndexFile(), JSON.stringify(entries, null, 2), "utf-8");
  }

  readSessionFile(id: string): Record<string, unknown> | null {
    const fp = this.sessionFile(id);
    if (!existsSync(fp)) return null;
    try {
      return JSON.parse(readFileSync(fp, "utf-8"));
    } catch {
      return null;
    }
  }

  listSessionFiles(): string[] {
    const dir = this.sessionsDir();
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "index.json");
  }
}
