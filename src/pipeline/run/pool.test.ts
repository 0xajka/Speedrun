import { describe, expect, it } from "vitest";
import { mapPool, runPool } from "./pool.ts";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

describe("runPool", { timeout: 30_000 }, () => {
  it("runs every item with at most N in flight", async () => {
    let active = 0;
    let peak = 0;
    const done: number[] = [];
    await runPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      active += 1;
      peak = Math.max(peak, active);
      await tick();
      done.push(n);
      active -= 1;
    });
    expect(done.sort()).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(peak).toBe(3);
  });

  it("stops taking new items once shouldStop is true", async () => {
    const started: number[] = [];
    await runPool(
      [1, 2, 3, 4, 5],
      1,
      async (n) => {
        started.push(n);
      },
      () => started.length >= 2,
    );
    expect(started).toEqual([1, 2]);
  });

  it("drains in-flight work and stops assigning items after a worker fails", async () => {
    const started: number[] = [];
    const finished: number[] = [];
    const failure = new Error("could not save the script");
    const run = runPool([1, 2, 3, 4], 2, async (item) => {
      started.push(item);
      if (item === 1) throw failure;
      await tick();
      finished.push(item);
    });
    await expect(run).rejects.toBe(failure);
    expect(finished).toEqual([2]);
    expect(started).toEqual([1, 2]);
  });

  it("handles an empty list and rejects a bad concurrency", async () => {
    await expect(runPool([], 2, async () => {})).resolves.toBeUndefined();
    await expect(runPool([1], 0, async () => {})).rejects.toThrow(/positive integer/);
  });
});

describe("mapPool", { timeout: 30_000 }, () => {
  it("keeps results in input order", async () => {
    const out = await mapPool([30, 10, 20], 3, async (ms, index) => {
      await new Promise((resolve) => setTimeout(resolve, ms));
      return `${index}:${ms}`;
    });
    expect(out).toEqual(["0:30", "1:10", "2:20"]);
  });
});
