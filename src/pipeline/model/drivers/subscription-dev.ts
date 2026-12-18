import { tmpdir } from "node:os";
import { routeToClaude } from "../stand-ins/checker.ts";
import { isToolRequest, type ModelRequest, type ModelRunner } from "../types.ts";
import { type RunProcess, runSubscriptionDevProcess } from "./subscription-dev-process.ts";
import { parseClaudeReply } from "./subscription-dev-reply.ts";

export interface SubscriptionDevSettings {
  command: string;
  concurrency: number;
  timeoutMs: number;
  checkerModel: string;
  hostEnvironment: Readonly<Record<string, string | undefined>>;
}

export class PictureNotSentError extends Error {
  readonly retryable = false;

  constructor(label: string) {
    super(`subscription-dev: ${label} cannot inspect this picture with the subscription checker`);
    this.name = "PictureNotSentError";
  }
}

export const HOST_NAMES_FOR_CLAUDE = [
  "HOME",
  "PATH",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "LANG",
  "CLAUDE_CONFIG_DIR",
] as const;

export function claudeEnvironment(
  host: SubscriptionDevSettings["hostEnvironment"],
): Record<string, string> {
  return Object.fromEntries(
    HOST_NAMES_FOR_CLAUDE.flatMap((name) => {
      const value = host[name];
      return value ? [[name, value]] : [];
    }),
  );
}

export function claudeArgs(request: ModelRequest, model: string): string[] {
  return [
    "--print",
    ...(request.images?.length
      ? ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"]
      : ["--output-format", "json"]),
    "--model",
    model,
    ...["--system-prompt", request.system, "--tools", ""],
    ...["--safe-mode", "--strict-mcp-config", "--no-session-persistence"],
    ...["--disable-slash-commands", "--permission-prompts", "none"],
    ...(request.thinking ? ["--effort", request.thinking.effort] : []),
    ...(isToolRequest(request) ? ["--json-schema", JSON.stringify(request.tool.input_schema)] : []),
  ];
}

const mediaTypeField = "media_type";
function claudeInput(request: ModelRequest): string {
  if (!request.images?.length) return request.user;
  const content = [
    { type: "text", text: request.user },
    ...request.images.map(({ mediaType, data }) => ({
      type: "image",
      source: {
        type: "base64",
        [mediaTypeField]: mediaType,
        data: Buffer.from(data).toString("base64"),
      },
    })),
  ];
  return `${JSON.stringify({ type: "user", message: { role: "user", content } })}\n`;
}

interface Gate {
  run<T>(work: () => Promise<T>, signal: AbortSignal | undefined): Promise<T>;
}

function createGate(limit: number): Gate {
  let running = 0;
  const waiting = new Set<() => void>();
  const enter = (signal: AbortSignal | undefined) =>
    new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(signal.reason);
        return;
      }
      if (running < limit) {
        running += 1;
        resolve();
        return;
      }
      const onAbort = () => {
        waiting.delete(admit);
        reject(signal?.reason);
      };
      const admit = () => {
        signal?.removeEventListener("abort", onAbort);
        running += 1;
        resolve();
      };
      waiting.add(admit);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
  const leave = () => {
    running -= 1;
    const next = waiting.values().next();
    if (next.done) return;
    waiting.delete(next.value);
    next.value();
  };
  return {
    async run(work, signal) {
      await enter(signal);
      try {
        return await work();
      } finally {
        leave();
      }
    },
  };
}

function checkSettings(settings: SubscriptionDevSettings): void {
  const problems = [
    settings.command.trim() ? null : "command is empty",
    Number.isInteger(settings.concurrency) && settings.concurrency > 0
      ? null
      : `invalid concurrency (${settings.concurrency}). Use a positive integer`,
    Number.isInteger(settings.timeoutMs) && settings.timeoutMs > 0
      ? null
      : `invalid timeoutMs (${settings.timeoutMs}). Use a positive integer`,
    settings.checkerModel.startsWith("claude-")
      ? null
      : `checkerModel must be a Claude model, got ${settings.checkerModel}`,
  ].filter((problem) => problem !== null);
  if (problems.length > 0) {
    throw new Error(`createSubscriptionDevDriver: ${problems.join("; ")}`);
  }
}

export function createSubscriptionDevDriver(
  settings: SubscriptionDevSettings,
  runProcess: RunProcess = runSubscriptionDevProcess,
): ModelRunner {
  checkSettings(settings);
  const gate = createGate(settings.concurrency);
  const env = claudeEnvironment(settings.hostEnvironment);
  const cwd = tmpdir();
  return (request) => {
    const pictures = request.images ?? [];
    if (
      pictures.length &&
      (request.agent !== "imageChecker" ||
        pictures.some((picture) => picture.data.byteLength > 5 * 1024 * 1024))
    ) {
      return Promise.reject(new PictureNotSentError(request.label));
    }
    const route = routeToClaude(request.model, settings.checkerModel);
    return gate.run(async () => {
      const exit = await runProcess({
        program: settings.command,
        args: claudeArgs(request, route.model),
        stdin: claudeInput(request),
        env,
        cwd,
        timeoutMs: settings.timeoutMs,
        signal: request.signal,
      });
      return parseClaudeReply(exit, {
        streamed: pictures.length > 0,
        label: request.label,
        model: route.model,
        structured: isToolRequest(request),
      });
    }, request.signal);
  };
}
