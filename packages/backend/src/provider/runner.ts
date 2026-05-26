import { spawn } from "child_process";
import { createWriteStream, existsSync, mkdirSync } from "fs";
import { join } from "path";
import { getAdapter, setActiveProvider, clearActiveProvider, type ProviderHttpRequest } from "./index.js";
import { AppError } from "../error.js";

const POLL_INTERVAL_MS = 200;
const DEFAULT_TIMEOUT_SECS = 120;

export async function* runCliProvider(
  providerId: string,
  prompt: string,
  timeoutSecs?: number,
  signal?: AbortSignal
): AsyncGenerator<string, string, unknown> {
  const adapter = getAdapter(providerId);
  if (!adapter || !adapter.buildCommand) {
    throw new AppError({ code: "UNSUPPORTED_PROVIDER", message: `Provider ${providerId} does not support CLI mode` });
  }

  const { command, args } = adapter.buildCommand(prompt);
  const timeout = (timeoutSecs ?? DEFAULT_TIMEOUT_SECS) * 1000;

  const child = spawn(command, args, {
    stdio: ["ignore", "pipe", "pipe"],
    timeout,
  });

  const controller = new AbortController();
  const combinedSignal = signal
    ? combineSignals(signal, controller.signal)
    : controller.signal;

  let fullOutput = "";

  try {
    for await (const chunk of streamStdout(child, combinedSignal)) {
      fullOutput += chunk;
      yield chunk;
    }
  } finally {
    if (!child.killed) {
      child.kill();
    }
  }

  const exitCode = await new Promise<number | null>((resolve) => {
    child.on("exit", (code) => resolve(code));
    child.on("error", () => resolve(null));
  });

  if (exitCode !== 0 && exitCode !== null && !fullOutput) {
    throw new AppError({
      code: "PROVIDER_SPAWN_FAILED",
      message: `Provider ${providerId} exited with code ${exitCode}`,
      recoverable: true,
    });
  }

  return fullOutput;
}

export async function* runApiProvider(
  request: ProviderHttpRequest,
  timeoutSecs?: number,
  signal?: AbortSignal
): AsyncGenerator<string, string, unknown> {
  const timeout = (timeoutSecs ?? DEFAULT_TIMEOUT_SECS) * 1000;

  const controller = new AbortController();
  const combinedSignal = signal
    ? combineSignals(signal, controller.signal)
    : controller.signal;

  const timeoutId = setTimeout(() => controller.abort(), timeout);

  let response: Response;
  try {
    response = await fetch(request.url, {
      method: request.method,
      headers: Object.fromEntries(request.headers),
      body: JSON.stringify(request.body),
      signal: combinedSignal,
    });
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new AppError({ code: "CANCELLED", message: "Request was cancelled", recoverable: true });
    }
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("timed out") || msg.includes("timeout")) {
      throw new AppError({ code: "PROVIDER_TIMEOUT", message: `Provider did not respond within ${timeout / 1000}s`, recoverable: true });
    }
    throw new AppError({ code: "NETWORK_ERROR", message: "Could not connect to provider API", recoverable: true, debug: { error: msg } });
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const errCode = response.status === 401 ? "CREDENTIAL_INVALID"
      : response.status === 429 ? "RATE_LIMITED"
      : "API_ERROR";
    throw new AppError({
      code: errCode,
      message: `Provider returned HTTP ${response.status}: ${body}`,
      recoverable: true,
    });
  }

  if (!response.body) {
    throw new AppError({ code: "API_ERROR", message: "No response body from provider", recoverable: true });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const providerId = extractProviderIdFromUrl(request.url);
  let fullOutput = "";
  let buffer = "";

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith(":")) continue;

        const delta = extractSSEDelta(providerId, trimmed);
        if (delta !== null) {
          fullOutput += delta;
          yield delta;
        }
      }
    }

    if (buffer.trim()) {
      const delta = extractSSEDelta(providerId, buffer.trim());
      if (delta !== null) {
        fullOutput += delta;
        yield delta;
      }
    }

    return fullOutput;
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new AppError({ code: "CANCELLED", message: "Request was cancelled by user", recoverable: true });
    }
    throw err;
  } finally {
    reader.releaseLock();
  }
}

async function* streamStdout(
  child: ReturnType<typeof spawn>,
  signal: AbortSignal
): AsyncGenerator<string> {
  if (!child.stdout) return;

  const reader = child.stdout as NodeJS.ReadableStream;
  const chunks: string[] = [];
  let resolveChunk: ((value: string | null) => void) | null = null;
  let waitForChunk: Promise<string | null> | null = null;

  reader.on("data", (data: Buffer) => {
    const text = data.toString("utf-8");
    if (resolveChunk) {
      resolveChunk(text);
      resolveChunk = null;
    } else {
      chunks.push(text);
    }
  });

  reader.on("end", () => {
    if (resolveChunk) {
      resolveChunk(null);
      resolveChunk = null;
    }
  });

  reader.on("error", () => {
    if (resolveChunk) {
      resolveChunk(null);
      resolveChunk = null;
    }
  });

  signal.addEventListener("abort", () => {
    if (!child.killed) child.kill();
    if (resolveChunk) {
      resolveChunk(null);
      resolveChunk = null;
    }
  });

  while (true) {
    if (signal.aborted) break;

    if (chunks.length > 0) {
      yield chunks.shift()!;
    } else {
      waitForChunk = new Promise<string | null>((resolve) => {
        resolveChunk = resolve;
      });
      const chunk = await waitForChunk;
      if (chunk === null) break;
      yield chunk;
    }
  }
}

function extractProviderIdFromUrl(url: string): string {
  if (url.includes("openai.com")) return "chatgpt";
  if (url.includes("anthropic.com")) return "claude";
  if (url.includes("googleapis.com") || url.includes("generativelanguage")) return "gemini";
  if (url.includes("openrouter.ai")) return "openrouter";
  return "chatgpt";
}

function extractSSEDelta(providerId: string, line: string): string | null {
  const data = line.startsWith("data: ") ? line.slice(6) : line;
  if (data.trim() === "[DONE]") return null;

  let json: Record<string, unknown>;
  try {
    json = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return null;
  }

  switch (providerId) {
    case "chatgpt":
    case "openrouter": {
      const choices = json["choices"] as Array<Record<string, unknown>> | undefined;
      if (!choices || choices.length === 0) return null;
      const delta = choices[0]["delta"] as Record<string, unknown> | undefined;
      if (!delta) return null;
      const content = delta["content"];
      return typeof content === "string" ? content : null;
    }
    case "claude": {
      if (json["type"] !== "content_block_delta") return null;
      const delta = json["delta"] as Record<string, unknown> | undefined;
      if (!delta) return null;
      const text = delta["text"];
      return typeof text === "string" ? text : null;
    }
    case "gemini": {
      const candidates = json["candidates"] as Array<Record<string, unknown>> | undefined;
      if (!candidates || candidates.length === 0) return null;
      const content = candidates[0]["content"] as Record<string, unknown> | undefined;
      if (!content) return null;
      const parts = content["parts"] as Array<Record<string, unknown>> | undefined;
      if (!parts || parts.length === 0) return null;
      const text = parts[0]["text"];
      return typeof text === "string" ? text : null;
    }
    default:
      return null;
  }
}

function combineSignals(...signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      return controller.signal;
    }
    signal.addEventListener("abort", () => controller.abort(), { once: true });
  }
  return controller.signal;
}
