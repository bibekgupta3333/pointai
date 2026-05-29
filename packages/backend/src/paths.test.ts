import { describe, it, expect, vi } from "vitest";
import { homeDir, pointerRoot, isPointerOwnedPath } from "./paths.js";

vi.mock("os", () => ({
  homedir: () => "/Users/testuser",
}));

vi.mock("process", () => {
  const actual = vi.importActual("process");
  return {
    ...actual,
    platform: "darwin",
  };
});

describe("paths", () => {
  describe("homeDir", () => {
    it("returns the mocked home directory", () => {
      expect(homeDir()).toBe("/Users/testuser");
    });
  });

  describe("pointerRoot", () => {
    it("resolves to ~/.pointer", () => {
      expect(pointerRoot()).toBe("/Users/testuser/.pointer");
    });
  });

  describe("isPointerOwnedPath", () => {
    it("returns true for paths under pointer root", () => {
      expect(isPointerOwnedPath("/Users/testuser/.pointer/sessions/abc.json")).toBe(true);
    });

    it("returns true for the root itself", () => {
      expect(isPointerOwnedPath("/Users/testuser/.pointer")).toBe(true);
    });

    it("returns false for paths outside pointer root", () => {
      expect(isPointerOwnedPath("/Users/testuser/Documents/file.txt")).toBe(false);
    });

    it("returns false for null or empty paths", () => {
      expect(isPointerOwnedPath("")).toBe(false);
      expect(isPointerOwnedPath("/tmp")).toBe(false);
    });
  });
});
