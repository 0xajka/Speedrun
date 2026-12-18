import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";

export interface ProcessCall {
  program: string;
  args: readonly string[];
  stdin: string;
  env: Readonly<Record<string, string>>;
  cwd: string;
  timeoutMs: number;
  signal: AbortSignal | undefined;
}

export interface ProcessExit {
  code: number | null;
  stdout: string;
  stderr: string;
}

export type RunProcess = (call: ProcessCall) => Promise<ProcessExit>;

export class ProcessTimeoutError extends Error {
  readonly retryable = true;

  constructor(program: string, timeoutMs: number) {
    super(
      `runSubscriptionDevProcess: ${program} gave no answer within ${timeoutMs} ms and was stopped`,
    );
    this.name = "ProcessTimeoutError";
  }
}

export class ProcessStartError extends Error {
  readonly retryable = false;

  constructor(program: string, cause: Error) {
    super(`runSubscriptionDevProcess: cannot start ${program}: ${cause.message}`);
    this.name = "ProcessStartError";
  }
}

const KILL_GRACE_MS = 2000;

export const runSubscriptionDevProcess: RunProcess = (call) =>
  new Promise((resolve, reject) => {
    if (call.signal?.aborted) {
      reject(call.signal.reason);
      return;
    }
    const child: ChildProcessWithoutNullStreams = spawn(call.program, [...call.args], {
      cwd: call.cwd,
      env: { ...call.env } as NodeJS.ProcessEnv,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    let settled = false;
    const stop = (reason: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      call.signal?.removeEventListener("abort", onAbort);
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS).unref();
      reject(reason);
    };
    const onAbort = () => stop(call.signal?.reason);
    const timer = setTimeout(
      () => stop(new ProcessTimeoutError(call.program, call.timeoutMs)),
      call.timeoutMs,
    );
    call.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", (error) => stop(new ProcessStartError(call.program, error)));
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      call.signal?.removeEventListener("abort", onAbort);
      resolve({
        code,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
      });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(call.stdin);
  });
