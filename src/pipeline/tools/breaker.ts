export interface BreakerPolicy {
  failuresToOpen: number;
  probeEveryMs: number;
}

export const BREAKER_POLICY: BreakerPolicy = { failuresToOpen: 5, probeEveryMs: 60_000 };

type BreakerState =
  | { name: "closed"; failures: number }
  | { name: "open"; probeAt: number }
  | { name: "probing"; until: number }
  | { name: "held"; reason: string };

type Admission =
  | { send: true; generation: number }
  | { send: false; wakeAt: number | null; reason: string };

export interface Breaker {
  admit(now: number): Admission;
  succeeded(generation: number): void;
  failed(now: number, generation: number): void;
  release(now: number, generation: number): void;
  hold(reason: string): void;
  readonly wakeAt: number | null;
  readonly state: BreakerState["name"];
}

export function createBreaker(policy: BreakerPolicy = BREAKER_POLICY): Breaker {
  let state: BreakerState = { name: "closed", failures: 0 };
  let generation = 0;
  const open = (now: number) => {
    generation += 1;
    state = { name: "open", probeAt: now + policy.probeEveryMs };
  };
  return {
    admit(now) {
      if (state.name === "closed") return { send: true, generation };
      if (state.name === "held") return { send: false, wakeAt: null, reason: state.reason };
      const wakeAt = state.name === "probing" ? state.until : state.probeAt;
      if (now < wakeAt) return { send: false, wakeAt, reason: "its breaker is open" };
      generation += 1;
      state = { name: "probing", until: now + policy.probeEveryMs };
      return { send: true, generation };
    },
    succeeded(ticket) {
      if (ticket !== generation) return;
      state = { name: "closed", failures: 0 };
    },
    failed(now, ticket) {
      if (ticket !== generation) return;
      if (state.name === "closed" && ++state.failures < policy.failuresToOpen) return;
      open(now);
    },
    release(now, ticket) {
      if (ticket === generation && state.name === "probing") open(now);
    },
    hold(reason) {
      generation += 1;
      state = { name: "held", reason };
    },
    get wakeAt() {
      if (state.name === "open") return state.probeAt;
      return state.name === "probing" ? state.until : null;
    },
    get state() {
      return state.name;
    },
  };
}
