import { type ChildProcess, fork } from "node:child_process";
import { z } from "zod";
import { childProcessEnv, env, need } from "../../../src/framework/env.ts";
import type { CodeRunner } from "../../../src/pipeline/questions/code-task.ts";

const IDLE_LIMIT_MS = 90_000;
const stopped = { status: "stopped", reason: "sandbox-error" } as const;
const reply = z.strictObject({
  id: z.int().positive(),
  result: z.union([
    z.strictObject({ status: z.literal("stopped"), reason: z.string().min(1) }),
    z.strictObject({ status: z.enum(["passed", "failed"]), checks: z.array(z.boolean()) }),
  ]),
});

interface Pending {
  count: number;
  resolve: (result: Awaited<ReturnType<CodeRunner>>) => void;
}

function start() {
  const settings = childProcessEnv({});
  settings.APP_ENV = env.APP_ENV;
  settings.SOLUTION_CHECK_CONCURRENCY = String(need(env, "SOLUTION_CHECK_CONCURRENCY"));
  if (env.SOLUTION_CHECK_CGROUP) settings.SOLUTION_CHECK_CGROUP = env.SOLUTION_CHECK_CGROUP;
  return fork(new URL("../../../src/worker/code-runner.ts", import.meta.url), [], {
    execArgv: [],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
    env: settings,
  });
}

export class CodeWorker {
  private readonly pending = new Map<number, Pending>();
  private readonly signal: AbortSignal | undefined;
  private child: ChildProcess | undefined;
  private exited = Promise.resolve();
  private sequence = 0;
  private closed = false;
  private timer: NodeJS.Timeout | undefined;

  constructor(signal?: AbortSignal) {
    this.signal = signal;
  }

  private stop = () => {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.timer);
    this.signal?.removeEventListener("abort", this.stop);
    for (const job of this.pending.values()) job.resolve(stopped);
    this.pending.clear();
    const child = this.child;
    if (!child) return;
    if (child.connected) child.disconnect();
    const deadline = setTimeout(() => child.kill("SIGKILL"), 2000);
    this.exited.then(() => clearTimeout(deadline));
  };

  private watch() {
    clearTimeout(this.timer);
    if (this.pending.size) this.timer = setTimeout(this.stop, IDLE_LIMIT_MS);
  }

  private receive = (message: unknown) => {
    const parsed = reply.safeParse(message);
    if (!parsed.success) return this.stop();
    const { id, result } = parsed.data;
    const job = this.pending.get(id);
    if (!job) return this.stop();
    if (
      result.status !== "stopped" &&
      (result.checks.length !== job.count ||
        result.checks.every(Boolean) !== (result.status === "passed"))
    )
      return this.stop();
    this.pending.delete(id);
    this.watch();
    job.resolve(result);
  };

  private connect() {
    const child = start();
    this.exited = new Promise<void>((resolve) => {
      child.once("exit", () => resolve());
      child.once("close", () => resolve());
    });
    child.on("message", this.receive);
    child.on("error", this.stop);
    child.once("disconnect", this.stop);
    child.once("exit", this.stop);
    this.signal?.addEventListener("abort", this.stop, { once: true });
    return child;
  }

  readonly runCode: CodeRunner = async (code, checks, timeLimitMs) => {
    this.signal?.throwIfAborted();
    if (this.closed) return stopped;
    try {
      this.child ??= this.connect();
      const child = this.child;
      const id = ++this.sequence;
      return await new Promise<Awaited<ReturnType<CodeRunner>>>((resolve) => {
        this.pending.set(id, { count: checks.length, resolve });
        if (this.pending.size === 1) this.watch();
        child.send({ id, task: { code, checks, timeLimitMs } }, (error) => {
          if (error) this.stop();
        });
      });
    } catch (error) {
      console.error("CodeWorker: could not send the code check", error);
      this.stop();
      return stopped;
    }
  };

  readonly close = () => {
    this.stop();
    return this.exited;
  };
}
