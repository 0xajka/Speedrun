import { setTimeout as delay } from "node:timers/promises";

export interface Clock {
  now(): number;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
}

async function wait(ms: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  try {
    await delay(ms, undefined, signal ? { signal } : {});
  } catch (error) {
    signal?.throwIfAborted();
    throw error;
  }
}

export const realClock: Clock = { now: () => Date.now(), sleep: wait };

export interface VirtualClock extends Clock {
  readonly slept: readonly number[];
}

export function virtualClock(start = 0): VirtualClock {
  let time = start;
  const slept: number[] = [];
  return {
    now: () => time,
    slept,
    async sleep(ms, signal) {
      signal?.throwIfAborted();
      slept.push(ms);
      time += Math.max(0, ms);
      await Promise.resolve();
    },
  };
}
