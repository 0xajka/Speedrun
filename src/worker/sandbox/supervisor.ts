import type { ChildProcessByStdio } from "node:child_process";
import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { z } from "zod";
import { SERVICE_ID } from "../../../contracts/service-identifiers.ts";
import type { SandboxReport } from "./contract.ts";
import { type DriverInput, type DriverReport, driverInput, driverReport } from "./contract.ts";
import { memoryGroup } from "./memory.ts";
import { type Limits, sandboxEnv } from "./policy.ts";

const DRIVER = fileURLToPath(new URL("./driver.ts", import.meta.url));
const POLL_MS = 50;
const OUTPUT_LIMIT = 64_000;
const TEARDOWN_MS = 15_000;
export const SANDBOX_PREFIX = `${SERVICE_ID}-solution-check-`;

const request = driverInput.omit({ home: true }).extend({
  root: z.string(),
  browsers: z.string(),
  cgroupParent: z.string(),
  limits: z.object({ memoryMb: z.number().int().positive(), timeMs: z.number().int().positive() }),
});

export interface ProcessRow {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
  readonly rssKb: number;
}

const execFileAsync = promisify(execFile);

export function parseProcessTable(text: string): ProcessRow[] {
  return text.split("\n").flatMap((line) => {
    const fields = line.trim().split(/\s+/).map(Number);
    const [pid, ppid, pgid, rssKb] = fields;
    if (fields.length !== 4 || pid === undefined || ppid === undefined) return [];
    if (pgid === undefined || rssKb === undefined || fields.some(Number.isNaN)) return [];
    return [{ pid, ppid, pgid, rssKb }];
  });
}

async function processTable(): Promise<ProcessRow[]> {
  const { stdout } = await execFileAsync("ps", ["-A", "-o", "pid=,ppid=,pgid=,rss="], {
    maxBuffer: 16_000_000,
  });
  return parseProcessTable(stdout);
}

export function sandboxMembers(
  rows: readonly ProcessRow[],
  driver: number,
  groups: ReadonlySet<number>,
): ProcessRow[] {
  const children = new Map<number, ProcessRow[]>();
  for (const row of rows) children.set(row.ppid, [...(children.get(row.ppid) ?? []), row]);
  const members = new Map<number, ProcessRow>();
  const queue = rows.filter((row) => row.pid === driver || groups.has(row.pgid));
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    if (members.has(next.pid)) continue;
    members.set(next.pid, next);
    for (const child of children.get(next.pid) ?? []) {
      if (!members.has(child.pid)) queue.push(child);
    }
  }
  return [...members.values()];
}

const kill = (target: number) => {
  try {
    process.kill(target, "SIGKILL");
  } catch {
    return;
  }
};

async function stopAll(driver: number, groups: Set<number>): Promise<void> {
  for (const group of groups) kill(-group);
  const deadline = performance.now() + TEARDOWN_MS;
  for (;;) {
    const members = sandboxMembers(await processTable(), driver, groups);
    if (members.length === 0) return;
    for (const member of members) groups.add(member.pgid);
    for (const group of new Set(members.map((member) => member.pgid))) kill(-group);
    for (const member of members) kill(member.pid);
    if (performance.now() > deadline)
      throw new Error(`runSandbox: ${members.length} sandbox processes outlived the teardown`);
    await sleep(100);
  }
}

function readReport(line: string | null): DriverReport | null {
  if (line === null) return null;
  try {
    const parsed = driverReport.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function supervise(
  input: DriverInput,
  browsers: string,
  limits: Limits,
  group: Awaited<ReturnType<typeof memoryGroup>> | null,
): Promise<SandboxReport> {
  const child = spawn(process.execPath, [DRIVER], {
    cwd: input.home,
    detached: true,
    env: sandboxEnv(input.home, browsers),
    stdio: ["pipe", "pipe", "ignore"],
  });
  const { done, result } = watchDriver(child);
  child.stdin.on("error", () => undefined);

  const pid = child.pid;
  if (pid === undefined) {
    await done;
    return { driver: null, stop: null, peakMb: 0 };
  }
  const groups = new Set([pid]);
  const started = performance.now();
  let finishedAt: number | null = null;
  let stop: SandboxReport["stop"] = null;
  let peakKb = 0;
  done.then(() => {
    finishedAt = performance.now();
  });
  try {
    await group?.attach(pid);
    child.stdin.end(JSON.stringify(input));
    while (finishedAt === null && process.connected) {
      const members = sandboxMembers(await processTable(), pid, groups);
      for (const member of members) groups.add(member.pgid);
      const rssKb = members.reduce((sum, member) => sum + member.rssKb, 0);
      peakKb = Math.max(peakKb, rssKb);
      stop = limitReached(limits, rssKb, started);
      if (stop !== null) break;
      const left = limits.timeMs - (performance.now() - started);
      await Promise.race([done, sleep(Math.max(0, Math.min(POLL_MS, left)))]);
    }
  } finally {
    await stopAll(pid, groups);
  }
  if (finishedAt !== null && finishedAt - started >= limits.timeMs && stop === null)
    stop = "time-limit";
  if (await group?.limited()) stop = "memory-limit";
  return {
    driver: stop === null ? readReport(result()) : null,
    stop,
    peakMb: Math.round(peakKb / 1024),
  };
}

async function run({
  document,
  policy,
  checks,
  pageTimeMs,
  root,
  browsers,
  cgroupParent,
  limits,
}: z.infer<typeof request>) {
  await processTable();
  if (!process.connected) throw new Error("the calling worker exited");
  const home = await mkdtemp(join(root, SANDBOX_PREFIX));
  try {
    const group =
      process.platform === "linux" ? await memoryGroup(cgroupParent, limits.memoryMb) : null;
    try {
      return await supervise(
        { document, policy, checks, home, ...(pageTimeMs === undefined ? {} : { pageTimeMs }) },
        browsers,
        limits,
        group,
      );
    } finally {
      await group?.close();
    }
  } finally {
    await rm(home, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  process.once("message", async (message) => {
    try {
      const report = await run(request.parse(message));
      if (process.connected) process.send?.(report);
    } finally {
      if (process.connected) process.disconnect?.();
    }
  });
}

function watchDriver(child: ChildProcessByStdio<Writable, Readable, null>) {
  let output = "";
  let line: string | null = null;
  const done = new Promise<void>((resolve) => {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (line !== null || output.length > OUTPUT_LIMIT) return;
      output += chunk;
      const end = output.indexOf("\n");
      if (end < 0) return;
      line = output.slice(0, end);
      resolve();
    });
    child.once("exit", () => resolve());
    child.once("error", () => resolve());
  });
  return { done, result: () => line };
}

function limitReached(limits: Limits, rssKb: number, started: number): SandboxReport["stop"] {
  if (rssKb > limits.memoryMb * 1024) return "memory-limit";
  return performance.now() - started >= limits.timeMs ? "time-limit" : null;
}
