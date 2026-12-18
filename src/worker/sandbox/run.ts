import { fork } from "node:child_process";
import { basename, dirname } from "node:path";
import { environment } from "../../../contracts/environment-names.ts";
import { SERVICE_ID } from "../../../contracts/service-identifiers.ts";
import { env } from "../../framework/env.ts";
import { type PipelineCheck, type Policy, type SandboxReport, sandboxResult } from "./contract.ts";
import { type Limits, pageDocument } from "./policy.ts";

export { parseProcessTable, sandboxMembers } from "./supervisor.ts";

export interface SandboxSettings {
  readonly policy: Policy;
  readonly limits: Limits;
  readonly root: string;
  readonly pageTimeMs?: number;
}

let browsers: Promise<string> | undefined;

async function findBrowsers(): Promise<string> {
  const { chromium } = await import("playwright");
  let folder = chromium.executablePath();
  while (!/^chromium-\d+$/.test(basename(folder))) {
    if (dirname(folder) === folder)
      throw new Error("runSandbox: Playwright's browser folder was not found");
    folder = dirname(folder);
  }
  return dirname(folder);
}

export async function runSandbox(
  check: PipelineCheck,
  settings: SandboxSettings,
): Promise<SandboxReport> {
  if (
    ![settings.limits.timeMs, settings.limits.memoryMb, settings.pageTimeMs ?? 1].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    )
  ) {
    throw new Error("runSandbox: limits must be positive finite integers");
  }
  if (
    process.platform !== "linux" &&
    !(
      process.platform === "darwin" &&
      (env.APP_ENV === "local" || env.APP_ENV === "test") &&
      env.NODE_ENV !== "production"
    )
  ) {
    throw new Error("runSandbox: deployed checks require a Linux memory cgroup");
  }
  browsers ??= findBrowsers();
  const request = {
    ...settings,
    browsers: await browsers,
    cgroupParent: env.SOLUTION_CHECK_CGROUP ?? `/sys/fs/cgroup/${SERVICE_ID}-solution-checks`,
    document: pageDocument(check.code),
    checks: check.checks,
  };
  const supervisor = fork(new URL("./supervisor.ts", import.meta.url), [], {
    execArgv: [],
    detached: true,
    env: { [environment.nodeEnv]: "production" },
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  return new Promise((resolve, reject) => {
    let report: SandboxReport | undefined;
    supervisor.once("message", (message) => {
      report = sandboxResult.safeParse(message).data;
    });
    supervisor.once("error", reject);
    supervisor.once("exit", (code) => {
      if (code === 0 && report !== undefined) resolve(report);
      else reject(new Error("runSandbox: the sandbox supervisor failed"));
    });
    supervisor.send(request);
  });
}

export type { SandboxReport } from "./contract.ts";
