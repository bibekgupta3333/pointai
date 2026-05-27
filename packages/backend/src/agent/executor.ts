import { readFileSync, writeFileSync, existsSync } from "fs";
import { execSync } from "child_process";
import { isPointerOwnedPath } from "../paths.js";

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, string>;
}

export interface ToolResult {
  id: string;
  success: boolean;
  output: string;
  error?: string;
}

type ToolActivityCallback = (activity: { tool: string; status: "running" | "done" | "error"; result?: string }) => void;

export class MiniExecutor {
  onToolActivity: ToolActivityCallback | null = null;

  async execute(toolCall: ToolCall): Promise<ToolResult> {
    const { id, name, args } = toolCall;

    this.onToolActivity?.({ tool: name, status: "running" });

    try {
      switch (name) {
        case "read_file":
          return await this.readFile(id, args);
        case "write_file":
          return await this.writeFile(id, args);
        case "run_shell":
          return await this.runShell(id, args);
        case "browser_navigate":
          return await this.browserNavigate(id, args);
        default:
          this.onToolActivity?.({ tool: name, status: "error", result: "Unknown tool" });
          return { id, success: false, output: "", error: `Unknown tool: ${name}` };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.onToolActivity?.({ tool: name, status: "error", result: msg });
      return { id, success: false, output: "", error: msg };
    }
  }

  private async readFile(id: string, args: Record<string, string>): Promise<ToolResult> {
    const path = args.path || "";
    if (!isPointerOwnedPath(path)) {
      return { id, success: false, output: "", error: `Access denied: ${path} is outside ~/.pointer` };
    }
    if (!existsSync(path)) {
      return { id, success: false, output: "", error: `File not found: ${path}` };
    }
    const content = readFileSync(path, "utf-8");
    const result: ToolResult = { id, success: true, output: content };
    this.onToolActivity?.({ tool: "read_file", status: "done", result: `${path} (${content.length} chars)` });
    return result;
  }

  private async writeFile(id: string, args: Record<string, string>): Promise<ToolResult> {
    const path = args.path || "";
    const content = args.content || "";
    if (!isPointerOwnedPath(path)) {
      return { id, success: false, output: "", error: `Access denied: ${path} is outside ~/.pointer` };
    }
    writeFileSync(path, content, "utf-8");
    const result: ToolResult = { id, success: true, output: `Written ${content.length} chars to ${path}` };
    this.onToolActivity?.({ tool: "write_file", status: "done", result: `${path}` });
    return result;
  }

  private async runShell(id: string, args: Record<string, string>): Promise<ToolResult> {
    const command = args.command || "";
    const timeoutMs = parseInt(args.timeout || "10000", 10);

    try {
      const output = execSync(command, {
        encoding: "utf-8",
        timeout: Math.min(timeoutMs, 30000),
        maxBuffer: 1024 * 1024,
      });
      const truncated = output.length > 2000 ? output.slice(0, 2000) + "\n... [truncated]" : output;
      const result: ToolResult = { id, success: true, output: truncated };
      this.onToolActivity?.({ tool: "run_shell", status: "done", result: truncated.slice(0, 100) });
      return result;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { id, success: false, output: "", error: msg };
    }
  }

  private async browserNavigate(id: string, args: Record<string, string>): Promise<ToolResult> {
    const url = args.url || "";
    const allowedDomains = ["https://github.com", "https://docs.github.com", "https://www.npmjs.com", "https://developer.mozilla.org"];
    const isAllowed = allowedDomains.some((d) => url.startsWith(d));
    if (!isAllowed) {
      return { id, success: false, output: "", error: `URL not in allowed domains: ${url}` };
    }

    const { exec } = await import("child_process");
    const openCmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
    return new Promise((resolve) => {
      exec(`${openCmd} "${url}"`, (err) => {
        if (err) {
          resolve({ id, success: false, output: "", error: err.message });
        } else {
          resolve({ id, success: true, output: `Opened ${url} in browser` });
        }
      });
    });
  }
}
