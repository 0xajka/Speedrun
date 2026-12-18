import { type Clock, realClock } from "./clock.ts";
import { type AdaptiveGate, createAdaptiveGate } from "./gate.ts";

const sharedGates = new Map<string, AdaptiveGate>();
const providerSlots: Readonly<Record<string, number>> = { cartesia: 5 };
const defaultSlots = 4;

export function configuredGate(
  driver: string,
  key: string,
  clock: Clock = realClock,
): AdaptiveGate {
  const scope = JSON.stringify([driver, key]);
  const known = clock === realClock ? sharedGates.get(scope) : undefined;
  if (known) return known;
  const company = key.slice(0, key.indexOf(":"));
  const gate = createAdaptiveGate({ key, ceiling: providerSlots[company] ?? defaultSlots, clock });
  if (clock === realClock) sharedGates.set(scope, gate);
  return gate;
}
