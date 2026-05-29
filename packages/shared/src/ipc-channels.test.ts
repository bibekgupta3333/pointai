import { describe, it, expect } from "vitest";
import { IPC } from "./ipc-channels.js";

describe("IPC channels", () => {
  it("all channel names use consistent prefix pattern", () => {
    const allKeys = Object.keys(IPC) as (keyof typeof IPC)[];
    const prefixed = allKeys.filter((k) => !k.includes("_"));
    for (const key of prefixed) {
      const val = IPC[key];
      if (val.includes(":")) {
        const prefix = val.split(":")[0];
        expect(["app", "fs", "security", "session", "context", "provider", "accessibility", "settings", "credentials", "voice", "agent"]).toContain(prefix);
      }
    }
  });

  it("defines app:initialize", () => {
    expect(IPC.INITIALIZE_APP).toBe("app:initialize");
  });

  it("defines app:diagnostics", () => {
    expect(IPC.GET_DIAGNOSTICS).toBe("app:diagnostics");
  });

  it("defines session:start", () => {
    expect(IPC.START_SESSION).toBe("session:start");
  });

  it("defines provider:status", () => {
    expect(IPC.GET_PROVIDER_STATUS).toBe("provider:status");
  });

  it("defines provider:set", () => {
    expect(IPC.SET_PROVIDER).toBe("provider:set");
  });

  it("defines settings:get", () => {
    expect(IPC.SETTINGS_GET).toBe("settings:get");
  });

  it("defines settings:update", () => {
    expect(IPC.SETTINGS_UPDATE).toBe("settings:update");
  });

  it("defines accessibility:check-trusted", () => {
    expect(IPC.CHECK_TRUSTED).toBe("accessibility:check-trusted");
  });

  it("defines voice:speak", () => {
    expect(IPC.SPEAK).toBe("voice:speak");
  });

  it("defines agent:approve", () => {
    expect(IPC.APPROVE_TOOL).toBe("agent:approve");
  });

  it("all values are unique", () => {
    const values = Object.values(IPC);
    const unique = new Set(values);
    expect(unique.size).toBe(values.length);
  });

  it("all values are strings", () => {
    for (const v of Object.values(IPC)) {
      expect(typeof v).toBe("string");
    }
  });
});
