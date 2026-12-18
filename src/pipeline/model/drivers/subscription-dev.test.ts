import { describe, expect, it } from "vitest";
import type { ModelRequest, ToolRequest } from "../types.ts";
import {
  claudeArgs,
  claudeEnvironment,
  createSubscriptionDevDriver,
  type SubscriptionDevSettings,
} from "./subscription-dev.ts";
import {
  type ProcessCall,
  type ProcessExit,
  ProcessTimeoutError,
  type RunProcess,
} from "./subscription-dev-process.ts";

const settings = (overrides: Partial<SubscriptionDevSettings> = {}): SubscriptionDevSettings => ({
  command: "claude",
  concurrency: 2,
  timeoutMs: 60_000,
  checkerModel: "claude-opus-5-5",
  hostEnvironment: {
    HOME: "/home/builder",
    PATH: "/usr/bin",
    ANTHROPIC_API_KEY: "sk-ant-not-to-be-used",
    ANTHROPIC_AUTH_TOKEN: "token-not-to-be-used",
    ANTHROPIC_BASE_URL: "http://proxy.invalid",
    CLAUDECODE: "1",
  },
  ...overrides,
});

const request: ModelRequest = {
  agent: "scriptWriter",
  model: "claude-sonnet-5-5",
  system: "You write scripts.",
  user: "Write one.",
  maxTokens: 100,
  label: "writer",
};

const toolRequest: ToolRequest = {
  ...request,
  model: "openai/gpt-6.2-astra",
  label: "verify narrated claims",
  tool: {
    name: "report",
    description: "verdict",
    input_schema: { type: "object", properties: { pass: { type: "boolean" } } },
  },
};

const answer = (fields: Record<string, unknown> = {}): ProcessExit => ({
  code: 0,
  stderr: "",
  stdout: JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    result: "a script",
    usage: {
      input_tokens: 1,
      output_tokens: 2,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    },
    ...fields,
  }),
});

function recordingProcess(reply: (call: ProcessCall) => Promise<ProcessExit>) {
  const calls: ProcessCall[] = [];
  const runProcess: RunProcess = (call) => {
    calls.push(call);
    return reply(call);
  };
  return { calls, runProcess };
}

const flagValue = (args: readonly string[], flag: string): string | undefined =>
  args[args.indexOf(flag) + 1];

describe("createSubscriptionDevDriver", { timeout: 60_000 }, () => {
  it("sends one headless request with the system prompt as an argument and the user text on stdin", async () => {
    const fake = recordingProcess(async () => answer());
    const driver = createSubscriptionDevDriver(settings(), fake.runProcess);
    const response = await driver({ ...request, thinking: { effort: "high" } });
    const call = fake.calls[0];
    expect(response).toEqual({
      text: "a script",
      stopReason: "end_turn",
      usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 },
      model: "claude-sonnet-5-5",
    });
    expect(call?.program).toBe("claude");
    expect(call?.stdin).toBe("Write one.");
    expect(call?.args).toContain("--print");
    expect(call && flagValue(call.args, "--system-prompt")).toBe("You write scripts.");
    expect(call && flagValue(call.args, "--tools")).toBe("");
    expect(call && flagValue(call.args, "--effort")).toBe("high");
    expect(call?.args).not.toContain("--json-schema");
  });

  it("never hands Claude Code an API key, a token or the parent session", async () => {
    const fake = recordingProcess(async () => answer());
    await createSubscriptionDevDriver(settings(), fake.runProcess)(request);
    expect(fake.calls[0]?.env).toEqual({ HOME: "/home/builder", PATH: "/usr/bin" });
  });

  it("answers another company's checker call on the Claude stand-in model, through the schema", async () => {
    const fake = recordingProcess(async () =>
      answer({ structured_output: { pass: true }, stop_reason: "tool_use" }),
    );
    const response = await createSubscriptionDevDriver(settings(), fake.runProcess)(toolRequest);
    const args = fake.calls[0]?.args ?? [];
    expect(flagValue(args, "--model")).toBe("claude-opus-5-5");
    expect(flagValue(args, "--json-schema")).toBe(JSON.stringify(toolRequest.tool.input_schema));
    expect(response.text).toBe('{"pass":true}');
    expect(response.model).toBe("claude-opus-5-5");
  });

  it("runs no more calls at once than its concurrency setting", async () => {
    let running = 0;
    let most = 0;
    const fake = recordingProcess(async () => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
      return answer();
    });
    const driver = createSubscriptionDevDriver(settings({ concurrency: 2 }), fake.runProcess);
    await Promise.all(Array.from({ length: 6 }, () => driver(request)));
    expect(fake.calls).toHaveLength(6);
    expect(most).toBe(2);
  });

  it("frees its slot when a call times out, so the calls behind it still run", async () => {
    let first = true;
    const fake = recordingProcess(async (call) => {
      if (!first) return answer();
      first = false;
      throw new ProcessTimeoutError(call.program, call.timeoutMs);
    });
    const driver = createSubscriptionDevDriver(settings({ concurrency: 1 }), fake.runProcess);
    const [timedOut, next] = await Promise.allSettled([driver(request), driver(request)]);
    expect(timedOut.status === "rejected" && timedOut.reason).toBeInstanceOf(ProcessTimeoutError);
    expect(next.status).toBe("fulfilled");
  });

  it("drops a queued call when its run is stopped, without starting it", async () => {
    let release: () => void = () => undefined;
    const fake = recordingProcess(
      () =>
        new Promise<ProcessExit>((resolve) => {
          release = () => resolve(answer());
        }),
    );
    const driver = createSubscriptionDevDriver(settings({ concurrency: 1 }), fake.runProcess);
    const controller = new AbortController();
    const busy = driver(request);
    const queued = driver({ ...request, signal: controller.signal });
    controller.abort(new Error("hard cap reached"));
    await expect(queued).rejects.toThrow("hard cap reached");
    release();
    await busy;
    expect(fake.calls).toHaveLength(1);
  });

  it("sends the checker pixels and fenced text in one user turn with tools disabled", async () => {
    const fake = recordingProcess(async () => {
      const done = answer({ structured_output: { pass: false } });
      return {
        ...done,
        stdout: `${JSON.stringify({ type: "system" })}\n${done.stdout}\n{"type":"notice"}\n`,
      };
    });
    const picture = { mediaType: "image/png" as const, data: new Uint8Array([8, 1, 5]) };
    await createSubscriptionDevDriver(
      settings(),
      fake.runProcess,
    )({ ...toolRequest, agent: "imageChecker", images: [picture] });
    const call = fake.calls[0];
    expect(call && JSON.parse(call.stdin).message).toEqual({
      role: "user",
      content: [
        { type: "text", text: toolRequest.user },
        { type: "image", source: { type: "base64", media_type: "image/png", data: "CAEF" } },
      ],
    });
    expect(call && flagValue(call.args, "--input-format")).toBe("stream-json");
    expect(call && flagValue(call.args, "--tools")).toBe("");
  });

  it("refuses a call that carries a picture instead of answering it unseen", async () => {
    const fake = recordingProcess(async () => answer());
    const driver = createSubscriptionDevDriver(settings(), fake.runProcess);
    const picture = { mediaType: "image/png" as const, data: new Uint8Array([1]) };
    await expect(driver({ ...request, images: [picture] })).rejects.toThrow(/cannot inspect/);
    expect(fake.calls).toHaveLength(0);
  });

  it("refuses settings that could not run safely", () => {
    const start = (overrides: Partial<SubscriptionDevSettings>) => () =>
      createSubscriptionDevDriver(settings(overrides));
    expect(start({ concurrency: 0 })).toThrow(/concurrency/);
    expect(start({ timeoutMs: 1.5 })).toThrow(/timeoutMs/);
    expect(start({ command: " " })).toThrow(/command/);
    expect(start({ checkerModel: "gpt-6.2-astra" })).toThrow(/Claude model/);
  });
});

describe("claudeArgs", { timeout: 60_000 }, () => {
  it("keeps the call hermetic: no tools, no saved session, no hooks or MCP servers", () => {
    const args = claudeArgs(request, "claude-sonnet-5-5");
    for (const flag of ["--safe-mode", "--strict-mcp-config", "--no-session-persistence"]) {
      expect(args).toContain(flag);
    }
    expect(flagValue(args, "--permission-prompts")).toBe("none");
    expect(flagValue(args, "--output-format")).toBe("json");
  });
});

describe("claudeEnvironment", { timeout: 60_000 }, () => {
  it("passes Claude Code's own config folder when the host sets one", () => {
    expect(claudeEnvironment({ CLAUDE_CONFIG_DIR: "/cfg", OPENAI_API_KEY: "x" })).toEqual({
      CLAUDE_CONFIG_DIR: "/cfg",
    });
  });
});
