import { fork } from "node:child_process";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeWorker } from "./code-worker.ts";

vi.mock("node:child_process", async (original) => {
  const api = await original<typeof import("node:child_process")>();
  return { ...api, fork: vi.fn(api.fork) };
});

const checks = [{ kind: "count" as const, selector: "p", expect: 1 }];
const unavailable = { status: "stopped", reason: "sandbox-error" };
const invalid = { status: "stopped", reason: "invalid-code-task" };

function runningChild() {
  const result = vi.mocked(fork).mock.results[0];
  if (result?.type !== "return") throw new Error("runningChild: missing worker");
  return result.value;
}

describe("code worker process", { timeout: 30_000 }, () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("starts no process for a bank without code", async () => {
    const worker = new CodeWorker();
    await worker.close();
    expect(fork).not.toHaveBeenCalled();
  });

  it("shares one process, refuses invalid checks and limits, and waits for the process to exit", async ({
    onTestFinished,
  }) => {
    const worker = new CodeWorker();
    onTestFinished(worker.close);
    const results = await Promise.all([
      worker.runCode({}, []),
      worker.runCode({}, checks, 0),
      worker.runCode({}, checks, 10_001),
      worker.runCode({ html: "x".repeat(20_001) }, checks),
    ]);
    expect(results).toEqual([invalid, invalid, invalid, invalid]);
    expect(fork).toHaveBeenCalledTimes(1);
    await worker.close();
    expect(runningChild().exitCode).toBe(0);
    expect(await worker.runCode({}, checks)).toEqual(unavailable);
  });

  it("stops outstanding checks when the worker exits unexpectedly", async ({ onTestFinished }) => {
    const worker = new CodeWorker();
    onTestFinished(worker.close);
    const jobs = [worker.runCode({}, checks), worker.runCode({}, checks)];
    runningChild().kill("SIGKILL");
    expect(await Promise.all(jobs)).toEqual([unavailable, unavailable]);
    expect(await worker.runCode({}, checks)).toEqual(unavailable);
    expect(fork).toHaveBeenCalledTimes(1);
  });

  it("stops a pending check on cancellation and refuses subsequent work", async ({
    onTestFinished,
  }) => {
    const controller = new AbortController();
    const worker = new CodeWorker(controller.signal);
    onTestFinished(worker.close);
    const job = worker.runCode({}, checks);
    controller.abort();
    expect(await job).toEqual(unavailable);
    await expect(worker.runCode({}, checks)).rejects.toMatchObject({ name: "AbortError" });
    await worker.close();
    expect(runningChild().connected).toBe(false);
  });

  it.each([
    { id: 1, result: { status: "passed", checks: [false] } },
    { id: 1, result: { status: "passed", checks: [] } },
    { id: 2, result: { status: "passed", checks: [true] } },
    { id: 1, result: { status: "passed" } },
  ])("rejects an inconsistent or misdirected message %o", async (message) => {
    const worker = new CodeWorker();
    try {
      const job = worker.runCode({}, checks);
      runningChild().emit("message", message);
      expect(await job).toEqual(unavailable);
    } finally {
      await worker.close();
    }
  });
});
