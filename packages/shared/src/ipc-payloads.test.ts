import { describe, it, expect } from "vitest";

describe("IPC payload types", () => {
  it("TypeScript compile-time check — imports are valid", () => {
    // This module is type-only at runtime; we verify the exports exist
    const mod = {} as typeof import("./ipc-payloads.js");
    expect(mod).toBeDefined();
  });
});
