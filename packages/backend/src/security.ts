const ALLOWED_COMMANDS = new Set([
  "ls", "cat", "head", "tail", "echo", "pwd", "which", "date",
  "grep", "find", "wc", "sort", "uniq", "cut", "tr", "tee",
  "mkdir", "cp", "mv", "rm", "chmod", "touch",
  "git", "node", "npm", "npx", "pnpm", "deno", "bun",
  "python", "python3", "pip", "pip3",
  "curl", "wget",
  "docker", "docker-compose",
  "ps", "top", "df", "du", "env",
  "code", "cursor", "vim", "nano",
]);

export function isAllowedCommand(cmd: string): boolean {
  const base = cmd.trim().split(/\s+/)[0];
  return ALLOWED_COMMANDS.has(base);
}

export function redactSensitive(text: string, patterns: string[]): string {
  let result = text;
  for (const pattern of patterns) {
    if (!pattern) continue;
    const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    result = result.replace(new RegExp(escaped, "gi"), "***");
  }
  return result;
}

export function redactContextText(text: string, patterns: string[]): string {
  if (!patterns || patterns.length === 0) return text;
  return redactSensitive(text, patterns);
}
