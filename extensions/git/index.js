import { createServer } from "../../mcp/mcp-utils.js";
import { execSync } from "child_process";

const TOOLS = [
  {
    name: "git_status",
    description: "Show working tree status (git status)",
    parameters: { cwd: { type: "string", description: "Working directory", default: "." } }
  },
  {
    name: "git_diff",
    description: "Show unstaged diff (git diff)",
    parameters: { cwd: { type: "string", description: "Working directory", default: "." } }
  },
  {
    name: "git_log",
    description: "Show recent commit history",
    parameters: { cwd: { type: "string", description: "Working directory", default: "." }, count: { type: "number", description: "Number of commits", default: 10 } }
  },
  {
    name: "git_branches",
    description: "List local branches",
    parameters: { cwd: { type: "string", description: "Working directory", default: "." } }
  },
  {
    name: "git_commit",
    description: "Create a git commit (stages all changes first)",
    parameters: { cwd: { type: "string", description: "Working directory", default: "." }, message: { type: "string", description: "Commit message", required: true } }
  },
  {
    name: "search_code",
    description: "Search codebase for a pattern",
    parameters: { cwd: { type: "string", description: "Working directory", default: "." }, pattern: { type: "string", description: "Search pattern (grep)", required: true } }
  }
];

function git(args, cwd) {
  return execSync(`git ${args}`, { cwd: cwd || ".", encoding: "utf-8", timeout: 10000 }).trim();
}

const handlers = {
  git_status: async ({ cwd = "." } = {}) => {
    try {
      const status = git("status", cwd);
      return { content: [{ type: "text", text: status }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }] };
    }
  },
  git_diff: async ({ cwd = "." } = {}) => {
    try {
      const diff = git("diff", cwd);
      return { content: [{ type: "text", text: diff || "No unstaged changes" }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }] };
    }
  },
  git_log: async ({ cwd = ".", count = 10 } = {}) => {
    try {
      const log = git(`log --oneline -${count}`, cwd);
      return { content: [{ type: "text", text: log }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }] };
    }
  },
  git_branches: async ({ cwd = "." } = {}) => {
    try {
      const branches = git("branch", cwd);
      return { content: [{ type: "text", text: branches }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }] };
    }
  },
  git_commit: async ({ cwd = ".", message }) => {
    try {
      git("add -A", cwd);
      const result = git(`commit -m ${JSON.stringify(message)}`, cwd);
      return { content: [{ type: "text", text: result }] };
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${e.message}` }] };
    }
  },
  search_code: async ({ cwd = ".", pattern }) => {
    try {
      const lines = execSync(`rg -n ${JSON.stringify(pattern)} --max-count 50`, { cwd, encoding: "utf-8", timeout: 10000 }).trim();
      return { content: [{ type: "text", text: lines || "No matches found" }] };
    } catch (e) {
      return { content: [{ type: "text", text: e.stdout?.trim() || "No matches found" }] };
    }
  }
};

createServer(TOOLS, handlers);
