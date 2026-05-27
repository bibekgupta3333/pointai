export { ApprovalState, getApprovalState } from "./approval.js";
export { MiniExecutor } from "./executor.js";
export type { PendingToolRequest } from "./approval.js";
export type { ToolCall, ToolResult } from "./executor.js";

import { getAdapter } from "../provider/index.js";
import type { ProviderAdapter, ProviderHttpRequest } from "../provider/index.js";
import { runApiProvider } from "../provider/runner.js";
import { getApprovalState, type PendingToolRequest } from "./approval.js";
import { MiniExecutor, type ToolCall, type ToolResult } from "./executor.js";

type ChunkCallback = (chunk: string) => void;
type ToolActivityCallback = (activity: { tool: string; status: "running" | "done" | "error"; result?: string }) => void;
type ApprovalRequestCallback = (request: PendingToolRequest) => void;

const AGENT_MAX_ITERATIONS = 10;
const AGENT_TIMEOUT_MS = 120_000;

const TOOL_DEFINITIONS = [
  {
    name: "read_file",
    description: "Read the contents of a file from the pointer-owned paths",
    parameters: { type: "object", properties: { path: { type: "string", description: "Absolute path to the file" } }, required: ["path"] },
  },
  {
    name: "write_file",
    description: "Write content to a file in pointer-owned paths",
    parameters: { type: "object", properties: { path: { type: "string", description: "Absolute path" }, content: { type: "string", description: "Content to write" } }, required: ["path", "content"] },
  },
  {
    name: "run_shell",
    description: "Execute a shell command (sandboxed, with timeout)",
    parameters: { type: "object", properties: { command: { type: "string", description: "Shell command to run" }, timeout: { type: "string", description: "Timeout in ms" } }, required: ["command"] },
  },
  {
    name: "browser_navigate",
    description: "Open a URL in the default browser",
    parameters: { type: "object", properties: { url: { type: "string", description: "URL to open" } }, required: ["url"] },
  },
];

function buildSystemPrompt(): string {
  return `You are Pointer, an AI coding assistant. You have access to the following tools:

${TOOL_DEFINITIONS.map((t) => `- ${t.name}: ${t.description}\n  Parameters: ${JSON.stringify(t.parameters)}`).join("\n")}

To use a tool, respond with a JSON block:
\`\`\`tool
{"name": "tool_name", "args": { "key": "value" }}
\`\`\`

After getting the result, continue the conversation. If you can answer without a tool, just respond normally.

IMPORTANT: Only use tools when necessary. Prefer answering directly.`;
}

export async function runAgentLoop(
  providerId: string,
  apiKey: string | undefined,
  model: string,
  prompt: string,
  cancelFlag: { aborted: boolean },
  onChunk: ChunkCallback,
  onToolActivity?: ToolActivityCallback,
  onApprovalRequest?: ApprovalRequestCallback,
): Promise<string> {
  const adapter = getAdapter(providerId);
  if (!adapter || adapter.kind !== "httpApi" || !adapter.buildChatRequest) {
    throw new Error(`Agent mode not supported for provider: ${providerId}`);
  }

  const approval = getApprovalState();
  const executor = new MiniExecutor();
  if (onToolActivity) executor.onToolActivity = onToolActivity;

  const systemPrompt = buildSystemPrompt();
  const messages: Array<{ role: string; content: string }> = [
    { role: "system", content: systemPrompt },
    { role: "user", content: prompt },
  ];

  let fullResponse = "";
  const startTime = Date.now();

  for (let iteration = 0; iteration < AGENT_MAX_ITERATIONS; iteration++) {
    if (cancelFlag.aborted) break;
    if (Date.now() - startTime > AGENT_TIMEOUT_MS) break;

    const chatRequest = adapter.buildChatRequest(
      messages[messages.length - 1].content,
      model,
      apiKey ?? "",
    );

    const requestWithHistory: ProviderHttpRequest = {
      ...chatRequest,
      body: {
        ...chatRequest.body,
        messages,
        stream: true,
      },
    };

    let responseText = "";
    const textGenerator = runApiProvider(requestWithHistory, undefined, { aborted: false } as AbortSignal);

    for await (const chunk of textGenerator) {
      if (cancelFlag.aborted) break;
      if (Date.now() - startTime > AGENT_TIMEOUT_MS) break;
      responseText += chunk;
    }

    if (!responseText.trim()) break;

    const toolBlock = extractToolCall(responseText);
    if (!toolBlock) {
      onChunk(responseText);
      fullResponse += responseText;
      break;
    }

    const [beforeTool, toolJson] = toolBlock;
    if (beforeTool.trim()) {
      onChunk(beforeTool);
      fullResponse += beforeTool;
    }

    const toolCall: ToolCall = {
      id: `tool_${iteration}_${Date.now()}`,
      name: toolJson.name,
      args: toolJson.args,
    };

    const pendingRequest: PendingToolRequest = {
      id: toolCall.id,
      toolName: toolCall.name,
      args: toolCall.args,
    };

    onApprovalRequest?.(pendingRequest);
    const approved = await approval.requestApproval(pendingRequest);

    if (!approved) {
      messages.push({ role: "assistant", content: responseText });
      messages.push({ role: "user", content: `The tool "${toolCall.name}" was denied by the user. Please proceed without it.` });
      continue;
    }

    const result = await executor.execute(toolCall);
    messages.push({ role: "assistant", content: responseText });
    messages.push({
      role: "user",
      content: `Tool "${toolCall.name}" result: ${result.success ? result.output : `Error: ${result.error}`}`,
    });
  }

  if (fullResponse === "") {
    fullResponse = "Agent completed with no final text response.";
  }

  return fullResponse;
}

function extractToolCall(text: string): [string, { name: string; args: Record<string, string> }] | null {
  const match = text.match(/```tool\s*\n([\s\S]*?)```/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1].trim());
    if (parsed && parsed.name) {
      const before = text.slice(0, match.index);
      return [before, { name: parsed.name, args: parsed.args || {} }];
    }
  } catch { /* not valid JSON */ }
  return null;
}
