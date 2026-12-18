import { mkdtemp, readFile, rmdir, statfs, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { SERVICE_ID } from "../../../contracts/service-identifiers.ts";

const CGROUP2_SUPER_MAGIC = 0x63677270;

export async function memoryGroup(parent: string, megabytes: number) {
  const fs = await statfs(parent);
  if (fs.type !== CGROUP2_SUPER_MAGIC)
    throw new Error("memoryGroup: a delegated cgroup v2 directory is required");
  const dir = await mkdtemp(join(parent, `${SERVICE_ID}-check-`));
  const set = (name: string, value: string) => writeFile(join(dir, name), value);
  try {
    await set("memory.max", String(Math.floor(megabytes * 1024 * 1024)));
    await set("memory.swap.max", "0");
    await set("memory.oom.group", "1");
  } catch (error) {
    await rmdir(dir);
    throw error;
  }
  return {
    attach: (pid: number) => set("cgroup.procs", String(pid)),
    async limited() {
      const events = await readFile(join(dir, "memory.events"), "utf8");
      return /^oom_kill [1-9]/m.test(events);
    },
    async close() {
      await set("cgroup.kill", "1");
      const deadline = performance.now() + 15_000;
      while (/^populated 1$/m.test(await readFile(join(dir, "cgroup.events"), "utf8"))) {
        if (performance.now() >= deadline) throw new Error("memoryGroup: timed out emptying group");
        await delay(25);
      }
      await rmdir(dir);
    },
  };
}
