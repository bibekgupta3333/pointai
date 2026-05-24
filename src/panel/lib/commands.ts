import { invoke } from "@tauri-apps/api/core";

export interface CommandDef {
  command: string;
  description: string;
  usage?: string;
  handler: (args: string[], dispatch: (action: unknown) => void) => string | void;
}

export function createCommands(
  dispatch: (action: unknown) => void,
  helpers: {
    lastMessage: () => string | null;
  },
): CommandDef[] {
  return [
    {
      command: "/help",
      description: "Show available commands",
      handler: () => {
        return [
          "/help — Show this help",
          "/clear — Clear conversation",
          "/settings — Open settings",
          "/model <provider> — Switch provider",
          "/retry — Retry last message",
          "/copy — Copy last response",
          "/lastsession — Re-render last session",
        ].join("\n");
      },
    },
    {
      command: "/clear",
      description: "Clear conversation",
      handler: () => {
        dispatch({ type: "RESET" });
      },
    },
    {
      command: "/settings",
      description: "Open settings",
      handler: () => {
        invoke("open_system_settings").catch(() => {});
      },
    },
    {
      command: "/model",
      description: "Switch provider/model",
      usage: "/model <provider_id>",
      handler: (args) => {
        const id = args[0];
        if (!id) return "Usage: /model <provider_id>. Available: opencode, codex, chatgpt, claude, gemini, openrouter";
        invoke("set_provider", { providerId: id }).catch(() => {});
        return `Switched to ${id}`;
      },
    },
    {
      command: "/retry",
      description: "Retry last message",
      handler: (_args, _dispatch) => {
        const last = helpers.lastMessage();
        if (last) {
          dispatch({ type: "RESET" } as never);
          return last;
        }
      },
    },
    {
      command: "/copy",
      description: "Copy last response",
      handler: () => {
        const last = helpers.lastMessage();
        if (last) {
          navigator.clipboard.writeText(last).catch(() => {});
        }
        return "Copied to clipboard";
      },
    },
    {
      command: "/lastsession",
      description: "Re-render last session",
      handler: async () => {
        try {
          const s = await invoke<{ id: string }>("replay_last_session");
          dispatch({ type: "REPLAY_SESSION", ...s } as never);
        } catch {
          return "No previous session found";
        }
      },
    },
  ];
}
