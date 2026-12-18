import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isFatalError } from "../../llm/errors.ts";
import {
  type ProcessCall,
  ProcessStartError,
  ProcessTimeoutError,
  runSubscriptionDevProcess,
} from "./subscription-dev-process.ts";

const nodeRunning = (script: string, overrides: Partial<ProcessCall> = {}): ProcessCall => ({
  program: process.execPath,
  args: ["-e", script],
  stdin: "",
  env: {},
  cwd: tmpdir(),
  timeoutMs: 10_000,
  signal: undefined,
  ...overrides,
});

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const START_BUDGET_MS = 30_000;
const EXIT_BUDGET_MS = 3_000;

async function within(ms: number, done: () => boolean): Promise<boolean> {
  const deadline = Date.now() + ms;
  while (!done() && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return done();
}

function hangingChild(overrides: Partial<ProcessCall>) {
  const pidFile = join(mkdtempSync(join(tmpdir(), "cc42-hang-")), "pid");
  const script = `require("node:fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000)`;
  const started = async (): Promise<number> => {
    if (!(await within(START_BUDGET_MS, () => existsSync(pidFile))))
      throw new Error("child never started");
    return Number(readFileSync(pidFile, "utf8"));
  };
  return { call: nodeRunning(script, overrides), started };
}

describe("runSubscriptionDevProcess", { timeout: 30_000 }, () => {
  it("feeds stdin and returns stdout, stderr and the exit code", async () => {
    const exit = await runSubscriptionDevProcess(
      nodeRunning(
        "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{process.stdout.write(s.toUpperCase());process.stderr.write('note');process.exitCode=3})",
        { stdin: "hello" },
      ),
    );
    expect(exit).toEqual({ code: 3, stdout: "HELLO", stderr: "note" });
  });

  it("gives the child only the environment it is handed", async () => {
    const exit = await runSubscriptionDevProcess(
      nodeRunning("process.stdout.write(JSON.stringify(Object.keys(process.env).sort()))", {
        env: { ONLY_THIS: "1" },
      }),
    );
    const names: unknown = JSON.parse(exit.stdout);
    expect(names).toContain("ONLY_THIS");
    expect(names).not.toContain("PATH");
    expect(names).not.toContain("HOME");
  });

  it("stops a child that hangs past its timeout, and the child is gone", async () => {
    const hung = hangingChild({ timeoutMs: 2_000 });
    const began = Date.now();
    const running = runSubscriptionDevProcess(hung.call).catch((caught: unknown) => caught);
    const pid = await hung.started();
    const error = await running;
    expect(error).toBeInstanceOf(ProcessTimeoutError);
    expect(isFatalError(error)).toBe(false);
    expect(Date.now() - began).toBeLessThan(6_000);
    expect(await within(EXIT_BUDGET_MS, () => !isAlive(pid))).toBe(true);
  });

  it("stops a child when the run is stopped, and the child is gone", async () => {
    const controller = new AbortController();
    const hung = hangingChild({ signal: controller.signal });
    const running = runSubscriptionDevProcess(hung.call).catch((caught: unknown) => caught);
    const pid = await hung.started();
    controller.abort(new Error("run stopped"));
    expect(await running).toEqual(new Error("run stopped"));
    expect(await within(EXIT_BUDGET_MS, () => !isAlive(pid))).toBe(true);
  });

  it("refuses at once when the run was already stopped", async () => {
    const controller = new AbortController();
    controller.abort(new Error("cap reached"));
    const call = nodeRunning("process.stdout.write('ran')", { signal: controller.signal });
    await expect(runSubscriptionDevProcess(call)).rejects.toThrow("cap reached");
  });

  it("reports a program that cannot start as fatal", async () => {
    const error = await runSubscriptionDevProcess(
      nodeRunning("", { program: "/nonexistent/claude-cc42" }),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProcessStartError);
    expect(isFatalError(error)).toBe(true);
  });
});
