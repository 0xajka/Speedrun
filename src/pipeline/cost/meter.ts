import type { CostEvent } from "./cost-event.ts";

export type UnknownPrice = "throw" | "record";

export class UnpricedCallError extends Error {
  readonly retryable = false;
  readonly event: CostEvent;

  constructor(event: CostEvent) {
    super(
      `toolLayer: the price table has no price for this ${event.model} call by ${event.agent ?? event.service} (${event.service}, ${event.quantity} ${event.unit}: ${event.inputTokens} in, ${event.outputTokens} out, ${event.cacheReadTokens} cache read, ${event.cacheWriteTokens} cache write)`,
    );
    this.name = "UnpricedCallError";
    this.event = event;
  }
}

export function unknownPriceFor(nodeEnv: string | undefined): UnknownPrice {
  return nodeEnv === "test" ? "throw" : "record";
}
