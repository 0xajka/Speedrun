import { tmpdir } from "node:os";
import { env, need } from "../../framework/env.ts";
import {
  admit,
  type SolutionCheckResult,
  type StopReason,
  solutionCheckRequest,
} from "./contract.ts";
import { createGate } from "./gate.ts";
import { DEFAULT_LIMITS, STRICT_POLICY } from "./policy.ts";
import { runSandbox, type SandboxReport } from "./run.ts";

export interface CheckOptions {
  readonly timeMs?: number;
  readonly pageTimeMs?: number;
  readonly memoryMb?: number;
  readonly root?: string;
}

const gate = createGate(need(env, "SOLUTION_CHECK_CONCURRENCY"));

const stopped = (reason: StopReason): SolutionCheckResult => ({ status: "stopped", reason });

export function verdict(report: SandboxReport, expected: number): SolutionCheckResult {
  if (report.stop !== null) return stopped(report.stop);
  const { driver } = report;
  if (driver === null || !driver.ran) return stopped("sandbox-error");
  if (driver.crashed) return stopped("page-crashed");
  if (driver.blocked.length > 0) return stopped("blocked-action");
  if (driver.timedOut) return stopped("time-limit");
  if (driver.checks.length !== expected) return stopped("sandbox-error");
  return { status: driver.checks.every(Boolean) ? "passed" : "failed", checks: driver.checks };
}

export async function runSolutionCheck(
  request: unknown,
  options: CheckOptions = {},
): Promise<SolutionCheckResult> {
  const admitted = admit(solutionCheckRequest.parse(request));
  if (admitted === null) return { status: "refused", reason: "not-pipeline-code" };
  const limits = {
    timeMs: Math.min(options.timeMs ?? DEFAULT_LIMITS.timeMs, DEFAULT_LIMITS.timeMs),
    memoryMb: Math.min(options.memoryMb ?? DEFAULT_LIMITS.memoryMb, DEFAULT_LIMITS.memoryMb),
  };
  const report = await gate(() =>
    runSandbox(admitted, {
      policy: STRICT_POLICY,
      limits,
      root: options.root ?? tmpdir(),
      ...(options.pageTimeMs === undefined ? {} : { pageTimeMs: options.pageTimeMs }),
    }),
  );
  return verdict(report, admitted.checks.length);
}
