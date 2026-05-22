#!/usr/bin/env node
// pointer-buffer.js — Temporary storage buffer for captured context,
// screenshots, region captures, and conversation history.
//
// Buffer size scales with system memory:
//   < 4GB  → 100MB
//   4-8GB  → 200MB
//   8-16GB → 500MB
//   > 16GB → 1GB
//
// LRU eviction: oldest items are removed when buffer exceeds max size.
//
// Usage:
//   import { PointerBuffer } from "./pointer-buffer.js";
//   const buf = new PointerBuffer();
//   buf.write("region-1.png", imageData, { type: "region", app: "Chrome" });
//   buf.write("conversation-1.json", conversationJSON, { type: "conversation" });
//   const item = buf.read("region-1.png");
//   buf.list();           // show all items sorted by age
//   buf.getStats();       // { itemCount, totalBytes, maxBytes, usagePercent }
//   buf.clear();          // empty the buffer

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync, statSync, renameSync } from "fs";
import { homedir, totalmem, platform } from "os";
import { join } from "path";

const KB = 1024;
const MB = 1024 * KB;
const GB = 1024 * MB;

const INDEX_FILE = "index.json";

export class PointerBuffer {
  constructor(options = {}) {
    this.baseDir = options.dir || join(homedir(), ".pointer", "buffer");
    this.maxBytes = options.maxBytes || this.detectMaxBytes();
    this.indexPath = join(this.baseDir, INDEX_FILE);
    this.items = {};
    this.dirty = false;
    this.init();
  }

  detectMaxBytes() {
    const mem = totalmem();
    if (mem < 4 * GB) return 100 * MB;
    if (mem < 8 * GB) return 200 * MB;
    if (mem < 16 * GB) return 500 * MB;
    return 1024 * MB;
  }

  init() {
    mkdirSync(this.baseDir, { recursive: true });
    if (existsSync(this.indexPath)) {
      try {
        this.items = JSON.parse(readFileSync(this.indexPath, "utf-8"));
      } catch { this.items = {}; }
    }
    this.evict();
  }

  saveIndex() {
    if (!this.dirty) return;
    writeFileSync(this.indexPath, JSON.stringify(this.items, null, 2), "utf-8");
    this.dirty = false;
  }

  write(key, data, meta = {}) {
    const filePath = join(this.baseDir, key);
    const size = typeof data === "string" ? Buffer.byteLength(data, "utf-8") : data.length;
    const now = Date.now();

    const entry = {
      key,
      size,
      created: now,
      accessed: now,
      type: meta.type || "unknown",
      app: meta.app || "",
      source: meta.source || "",
      path: filePath
    };

    writeFileSync(filePath, data);
    this.items[key] = entry;
    this.dirty = true;
    this.evict();
    this.saveIndex();
    return entry;
  }

  read(key) {
    const entry = this.items[key];
    if (!entry) return null;
    entry.accessed = Date.now();
    this.dirty = true;
    this.saveIndex();
    try {
      return readFileSync(entry.path);
    } catch {
      delete this.items[key];
      this.saveIndex();
      return null;
    }
  }

  delete(key) {
    const entry = this.items[key];
    if (!entry) return false;
    try { unlinkSync(entry.path); } catch {}
    delete this.items[key];
    this.dirty = true;
    this.saveIndex();
    return true;
  }

  totalBytes() {
    return Object.values(this.items).reduce((sum, e) => sum + e.size, 0);
  }

  evict() {
    const sorted = Object.values(this.items).sort((a, b) => a.accessed - b.accessed);
    while (this.totalBytes() > this.maxBytes && sorted.length > 0) {
      const oldest = sorted.shift();
      this.delete(oldest.key);
    }
  }

  list(filter = {}) {
    let entries = Object.values(this.items).sort((a, b) => b.created - a.created);
    if (filter.type) entries = entries.filter(e => e.type === filter.type);
    if (filter.limit) entries = entries.slice(0, filter.limit);
    return entries;
  }

  getStats() {
    const total = this.totalBytes();
    const fmt = (bytes) => {
      if (bytes < KB) return `${bytes}B`;
      if (bytes < MB) return `${(bytes / KB).toFixed(1)}KB`;
      return `${(bytes / MB).toFixed(1)}MB`;
    };
    return {
      itemCount: Object.keys(this.items).length,
      totalBytes: total,
      maxBytes: this.maxBytes,
      usagePercent: ((total / this.maxBytes) * 100).toFixed(1),
      humanTotal: fmt(total),
      humanMax: fmt(this.maxBytes),
      platform: platform(),
      memory: `${(totalmem() / GB).toFixed(1)}GB`
    };
  }

  clear() {
    for (const key of Object.keys(this.items)) {
      try { unlinkSync(this.items[key].path); } catch {}
    }
    this.items = {};
    this.dirty = true;
    this.saveIndex();
  }
}

// ---- CLI ----
function formatBytes(bytes) {
  if (bytes < KB) return `${bytes}B`;
  if (bytes < MB) return `${(bytes / KB).toFixed(1)}KB`;
  return `${(bytes / MB).toFixed(1)}MB`;
}

function humanTime(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return `${Math.floor(diff / 86400000)}d ago`;
}

function main() {
  const args = process.argv.slice(2);
  const buf = new PointerBuffer();

  if (args.includes("--stats") || args.length === 0) {
    const s = buf.getStats();
    console.log(`\n  Pointer Buffer`);
    console.log(`  ${"─".repeat(40)}`);
    console.log(`  Location:  ~/.pointer/buffer/`);
    console.log(`  Platform:  ${s.platform}`);
    console.log(`  Memory:    ${s.memory} RAM`);
    console.log(`  Capacity:  ${s.humanTotal} / ${s.humanMax} (${s.usagePercent}%)`);
    console.log(`  Items:     ${s.itemCount}`);
    console.log();
    const items = buf.list({ limit: 20 });
    if (items.length === 0) {
      console.log(`  (empty)`);
    } else {
      console.log(`  Items (newest first):`);
      for (const item of items) {
        console.log(`    ${item.key.padEnd(40)} ${formatBytes(item.size).padStart(8)}  ${item.type.padEnd(14)} ${humanTime(item.created)}`);
      }
    }
    console.log();
  }

  if (args.includes("--clear")) {
    buf.clear();
    console.log("  Buffer cleared.\n");
  }

  if (args.includes("--write")) {
    const key = args[args.indexOf("--write") + 1];
    const type = args.includes("--type") ? args[args.indexOf("--type") + 1] : "unknown";
    const data = args.includes("--data") ? args[args.indexOf("--data") + 1] : "";
    if (key && data) {
      buf.write(key, data, { type });
      console.log(`  Written: ${key} (${formatBytes(Buffer.byteLength(data, "utf-8"))})\n`);
    }
  }

  if (args.includes("--read")) {
    const key = args[args.indexOf("--read") + 1];
    if (key) {
      const data = buf.read(key);
      if (data) {
        if (args.includes("--text")) {
          console.log(data.toString("utf-8"));
        } else {
          console.log(`  Read: ${key} (${formatBytes(data.length)})\n`);
        }
      } else {
        console.log(`  Not found: ${key}\n`);
      }
    }
  }
}

if (process.argv[1]?.endsWith("pointer-buffer.js")) {
  main();
}
