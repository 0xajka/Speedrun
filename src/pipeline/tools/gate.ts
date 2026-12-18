import type { Clock } from "./clock.ts";

export class GateClosedError extends Error {
  readonly retryable = false;

  constructor(key: string, reason: string) {
    super(`provider gate ${key} is closed until a person acts: ${reason}`);
    this.name = "GateClosedError";
  }
}

export interface GateOptions {
  key: string;
  ceiling: number;
  start?: number;
  widenEveryMs?: number;
  clock: Clock;
}

export interface AdaptiveGate {
  run<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T>;
  pause(ms: number): void;
  rateLimited(retryAfterMs: number | null): void;
  succeeded(): void;
  close(reason: string): void;
  readonly slots: number;
  readonly inFlight: number;
  readonly pausedUntil: number;
  readonly closedFor: string | null;
}

const MINUTE_MS = 60_000;

interface GateState {
  slots: number;
  inFlight: number;
  pausedUntil: number;
  lastChange: number;
  closedFor: string | null;
}

function waitList() {
  const waiting = new Set<() => void>();
  return {
    wakeAll: () => {
      for (const wake of [...waiting]) wake();
    },
    freeSlot: (signal?: AbortSignal) =>
      new Promise<void>((resolve) => {
        const wake = () => {
          signal?.removeEventListener("abort", wake);
          waiting.delete(wake);
          resolve();
        };
        waiting.add(wake);
        signal?.addEventListener("abort", wake, { once: true });
      }),
  };
}

function checkedCeiling(key: string, ceiling: number): number {
  if (!Number.isInteger(ceiling) || ceiling < 1) {
    throw new Error(
      `createAdaptiveGate received ${key} ceiling ${ceiling}. Choose a positive integer.`,
    );
  }
  return ceiling;
}

async function enter(
  key: string,
  state: GateState,
  clock: Clock,
  freeSlot: (signal?: AbortSignal) => Promise<void>,
  signal: AbortSignal | undefined,
): Promise<void> {
  for (;;) {
    if (state.closedFor !== null) throw new GateClosedError(key, state.closedFor);
    if (signal?.aborted) throw signal.reason;
    const pause = state.pausedUntil - clock.now();
    if (pause > 0) {
      await clock.sleep(pause, signal);
      continue;
    }
    if (state.inFlight < state.slots) {
      state.inFlight += 1;
      return;
    }
    await freeSlot(signal);
  }
}

export function createAdaptiveGate(options: GateOptions): AdaptiveGate {
  const { key, clock } = options;
  const ceiling = checkedCeiling(key, options.ceiling);
  const widenEveryMs = options.widenEveryMs ?? MINUTE_MS;
  const state: GateState = {
    slots: Math.min(ceiling, options.start ?? Math.max(1, Math.ceil(ceiling / 4))),
    inFlight: 0,
    pausedUntil: 0,
    lastChange: clock.now(),
    closedFor: null,
  };
  const { wakeAll, freeSlot } = waitList();
  const pause = (ms: number) => {
    state.pausedUntil = Math.max(state.pausedUntil, clock.now() + ms);
  };

  return {
    async run(work, signal) {
      await enter(key, state, clock, freeSlot, signal);
      try {
        return await work();
      } finally {
        state.inFlight -= 1;
        wakeAll();
      }
    },
    pause,
    rateLimited(retryAfterMs) {
      state.slots = Math.max(1, Math.floor(state.slots / 2));
      state.lastChange = clock.now();
      if (retryAfterMs !== null) pause(retryAfterMs);
    },
    succeeded() {
      if (state.slots >= ceiling || clock.now() - state.lastChange < widenEveryMs) return;
      state.slots += 1;
      state.lastChange = clock.now();
      wakeAll();
    },
    close(reason) {
      state.closedFor ??= reason;
      wakeAll();
    },
    get slots() {
      return state.slots;
    },
    get inFlight() {
      return state.inFlight;
    },
    get pausedUntil() {
      return state.pausedUntil;
    },
    get closedFor() {
      return state.closedFor;
    },
  };
}
