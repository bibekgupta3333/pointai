import { createServer } from "../../mcp/mcp-utils.js";
import { execSync } from "child_process";

const TOOLS = [
  {
    name: "run_command",
    description: "Run a shell command (read-only/low risk only). Returns stdout + stderr + exit code.",
    parameters: {
      command: { type: "string", description: "Shell command to execute", required: true },
      cwd: { type: "string", description: "Working directory (defaults to project root)", default: "." },
      timeout: { type: "number", description: "Timeout in ms", default: 15000 }
    }
  },
  {
    name: "get_cwd",
    description: "Get the current working directory",
    parameters: {}
  },
  {
    name: "explain_error",
    description: "Analyze a terminal error output and explain what went wrong",
    parameters: {
      error_output: { type: "string", description: "The error text from terminal", required: true }
    }
  }
];

const BLOCKED_PATTERNS = [
  /^rm\s+-rf\s+\//, /^sudo\s+/, /^dd\s+/, /^:\(\)\{\s*\|:\s*&\};:/,
  /^mkfs/, /^fdisk/, /^dd/, /^shutdown/, /^reboot/, /^halt/,
  /^poweroff/, /^init\s+/, /^kill\s+-9/, /^chmod\s+777/
];

function isRisky(command) {
  return BLOCKED_PATTERNS.some(p => p.test(command.trim()));
}

function runCommand(command, cwd, timeout) {
  const result = { command, cwd, stdout: "", stderr: "", exitCode: null, blocked: false };
  if (isRisky(command)) {
    result.blocked = true;
    result.stderr = "Blocked by safety policy: this command is too risky for automatic execution.";
    return result;
  }
  try {
    const out = execSync(command, { cwd: cwd || ".", encoding: "utf-8", timeout: timeout || 15000, maxBuffer: 10 * 1024 * 1024 });
    result.stdout = out.trim();
    result.exitCode = 0;
  } catch (err) {
    result.stdout = err.stdout?.trim() || "";
    result.stderr = err.stderr?.trim() || err.message || "";
    result.exitCode = err.status ?? -1;
  }
  return result;
}

const handlers = {
  run_command: async ({ command, cwd = ".", timeout = 15000 }) => {
    const result = runCommand(command, cwd, timeout);
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  },
  get_cwd: async () => {
    return { content: [{ type: "text", text: JSON.stringify({ cwd: process.cwd() }) }] };
  },
  explain_error: async ({ error_output }) => {
    const result = {
      analysis: "Terminal error detected",
      error_preview: error_output.slice(0, 500),
      suggestions: []
    };
    if (/EACCES|permission denied/i.test(error_output)) {
      result.analysis = "Permission denied — the command lacks required filesystem or system permissions";
      result.suggestions = ["Try with proper permissions", "Check file ownership with `ls -la`", "Use `sudo` only if you understand the risk"];
    } else if (/command not found/i.test(error_output)) {
      result.analysis = "Command not found — the tool is not installed or not in PATH";
      result.suggestions = ["Install the missing tool", "Check PATH with `echo $PATH`", "Look for typos in the command"];
    } else if (/not a git repository/i.test(error_output)) {
      result.analysis = "Not a git repository — the current directory is not initialized with git";
      result.suggestions = ["Run `git init` to initialize", "Check you're in the right directory with `pwd`"];
    } else if (/npm ERR/i.test(error_output)) {
      result.analysis = "npm error during package operation";
      result.suggestions = ["Check `package.json` for issues", "Delete `node_modules` and run `npm install`", "Check disk space with `df -h`"];
    }
    return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
  }
};

createServer(TOOLS, handlers);
