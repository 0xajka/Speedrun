import { randomUUID } from "node:crypto";
import { type CostEvent, failedCostEvent, type ToolService } from "../cost/cost-event.ts";
import { type UnknownPrice, UnpricedCallError } from "../cost/meter.ts";
import { vendorOf } from "../llm/pricing.ts";
import { VENDOR_MODEL_IDS } from "../llm/pricing-table.ts";
import type { ModelDriverName } from "../model/types.ts";
import { BREAKER_POLICY, type Breaker, type BreakerPolicy, createBreaker } from "./breaker.ts";
import { type Clock, realClock } from "./clock.ts";
import { ProviderWaitingError, type SortedFailure, sortFailure } from "./failure.ts";
import { type AdaptiveGate, createAdaptiveGate, GateClosedError } from "./gate.ts";
import { configuredGate } from "./limits.ts";
import { refusedBeforeAcceptance } from "./provider-error.ts";

export interface RetryPolicy {
  tries: number;
  baseMs: number;
  capMs: number;
}

export const RETRY_POLICY: RetryPolicy = { tries: 5, baseMs: 5_000, capMs: 60_000 };

export type ProviderAlert =
  | { kind: "spendLimit"; key: string; reason: string }
  | { kind: "willNotPass"; key: string; reason: string }
  | { kind: "unpriced"; key: string; reason: string }
  | { kind: "waiting"; key: string; wakeAt: number | null; reason: string };

export interface ToolLayerOptions {
  driver: ModelDriverName;
  unknownPrice: UnknownPrice;
  clock?: Clock;
  random?: () => number;
  ceilingFor?: (gateKey: string) => number | null;
  retry?: RetryPolicy;
  breaker?: BreakerPolicy;
  alert?: (alert: ProviderAlert) => void;
  newRequestId?: () => string;
}

interface ToolCall extends Pick<CostEvent, "agent" | "stage" | "unit"> {
  service: ToolService;
  model: string;
  signal?: AbortSignal | undefined;
  singleAttempt?: boolean;
}

interface Billed<T> {
  value: T;
  bill: (requestId: string, at: Date) => CostEvent;
}

export type RecordCost = (event: CostEvent) => unknown;

export interface ToolLayer {
  readonly driver: ModelDriverName;
  call<T>(call: ToolCall, send: () => Promise<Billed<T>>, record: RecordCost): Promise<T>;
  breakerState(service: ToolService, model: string): Breaker["state"];
  gate(model: string): AdaptiveGate | null;
}

export class RetriesExhaustedError extends Error {
  readonly retryable = false;

  constructor(key: string, tries: number, reason: string) {
    super(`${key} failed ${tries} times in a row: ${reason}`);
    this.name = "RetriesExhaustedError";
  }
}

export function backoffMs(attempt: number, policy: RetryPolicy, random: () => number): number {
  return Math.floor(random() * Math.min(policy.capMs, policy.baseMs * 2 ** (attempt - 1)));
}

const companyOf = (model: string): string => vendorOf(model) ?? model.split("/")[0] ?? model;

interface LayerContext {
  options: ToolLayerOptions;
  clock: Clock;
  random: () => number;
  retry: RetryPolicy;
  alert: (alert: ProviderAlert) => void;
  newRequestId: () => string;
}

interface Attempt<T> {
  request: ToolCall;
  send: () => Promise<Billed<T>>;
  record: RecordCost;
  key: string;
  breaker: Breaker;
  gate: AdaptiveGate | null;
  attempt: number;
}

type Dispatched<T> = { retry: true; delay: number } | { retry: false; event: CostEvent; value: T };

function noteFailure<T>(
  ctx: LayerContext,
  at: Attempt<T>,
  failure: SortedFailure,
  generation: number,
  cancelled: boolean,
): void {
  if (failure.rateLimited) at.gate?.rateLimited(failure.retryAfterMs);
  else if (failure.retryAfterMs !== null) at.gate?.pause(failure.retryAfterMs);
  if (failure.kind === "spendLimit") {
    at.gate?.close(failure.reason);
    at.breaker.hold(failure.reason);
  } else if (cancelled || failure.kind === "willNotPass") {
    at.breaker.release(ctx.clock.now(), generation);
  } else {
    at.breaker.failed(ctx.clock.now(), generation);
  }
}

function afterFailure<T>(
  ctx: LayerContext,
  at: Attempt<T>,
  failure: SortedFailure,
  error: unknown,
  cancelled: boolean,
): Dispatched<T> {
  if (cancelled) throw error;
  if (failure.kind === "willNotPass") {
    ctx.alert({ kind: "willNotPass", key: at.key, reason: failure.reason });
    throw error;
  }
  if (at.breaker.state !== "closed") {
    const wakeAt = at.breaker.wakeAt;
    if (failure.kind === "spendLimit")
      ctx.alert({ kind: "spendLimit", key: at.key, reason: failure.reason });
    else ctx.alert({ kind: "waiting", key: at.key, wakeAt, reason: failure.reason });
    throw new ProviderWaitingError(at.key, wakeAt, failure.reason);
  }
  if (at.attempt >= ctx.retry.tries)
    throw new RetriesExhaustedError(at.key, at.attempt, failure.reason);
  return {
    retry: true,
    delay: failure.retryAfterMs ?? backoffMs(at.attempt, ctx.retry, ctx.random),
  };
}

async function dispatch<T>(ctx: LayerContext, at: Attempt<T>): Promise<Dispatched<T>> {
  if (at.request.signal?.aborted) throw at.request.signal.reason;
  const admission = at.breaker.admit(ctx.clock.now());
  if (!admission.send)
    throw new ProviderWaitingError(at.key, admission.wakeAt, admission.reason, true);
  const id = ctx.newRequestId();
  const sentAt = new Date(ctx.clock.now());
  let billed: Billed<T>;
  try {
    billed = await at.send();
  } catch (error) {
    const failure = sortFailure(error);
    const cancelled = at.request.signal?.aborted === true;
    noteFailure(ctx, at, failure, admission.generation, cancelled);
    const rejected = refusedBeforeAcceptance(error);
    await at.record(failedCostEvent(at.request, ctx.options.driver, id, sentAt, rejected));
    if (at.request.singleAttempt) throw error;
    return afterFailure(ctx, at, failure, error, cancelled);
  }
  at.breaker.succeeded(admission.generation);
  at.gate?.succeeded();
  return { retry: false, event: billed.bill(id, sentAt), value: billed.value };
}

async function settle<T>(
  ctx: LayerContext,
  key: string,
  { event, value }: { event: CostEvent; value: T },
  record: RecordCost,
): Promise<T> {
  if (!event.priced) {
    if (ctx.options.unknownPrice === "throw" || event.usd === null)
      throw new UnpricedCallError(event);
    ctx.alert({
      kind: "unpriced",
      key,
      reason: `the price table has no price for ${event.quantity} ${event.unit} of ${event.model}`,
    });
  }
  await record(event);
  return value;
}

const gateClosed = (key: string) => (error: unknown) => {
  if (error instanceof GateClosedError)
    throw new ProviderWaitingError(key, null, error.message, true);
  throw error;
};

function toolRegistry(options: ToolLayerOptions, clock: Clock) {
  const breakers = new Map<string, Breaker>();
  const gates = new Map<string, AdaptiveGate | null>();
  const breakerFor = (key: string): Breaker => {
    const known = breakers.get(key);
    if (known) return known;
    const made = createBreaker(options.breaker ?? BREAKER_POLICY);
    breakers.set(key, made);
    return made;
  };
  const gateFor = (model: string): AdaptiveGate | null => {
    const key = `${companyOf(model)}:${VENDOR_MODEL_IDS[model] ?? model}`;
    if (gates.has(key)) return gates.get(key) ?? null;
    if (!options.ceilingFor) {
      const gate = configuredGate(options.driver, key, clock);
      gates.set(key, gate);
      return gate;
    }
    const ceiling = options.ceilingFor(key);
    const made = ceiling === null ? null : createAdaptiveGate({ key, ceiling, clock });
    gates.set(key, made);
    return made;
  };
  return { breakerFor, gateFor };
}

export function createToolLayer(options: ToolLayerOptions): ToolLayer {
  const ctx: LayerContext = {
    options,
    clock: options.clock ?? realClock,
    random: options.random ?? Math.random,
    retry: options.retry ?? RETRY_POLICY,
    alert: options.alert ?? (() => undefined),
    newRequestId: options.newRequestId ?? randomUUID,
  };
  const { breakerFor, gateFor } = toolRegistry(options, ctx.clock);
  async function call<T>(
    request: ToolCall,
    send: () => Promise<Billed<T>>,
    record: RecordCost,
  ): Promise<T> {
    const key = `${companyOf(request.model)}:${request.service}`;
    const breaker = breakerFor(key);
    const gate = gateFor(request.model);
    for (let attempt = 1; ; attempt += 1) {
      const at: Attempt<T> = { request, send, record, key, breaker, gate, attempt };
      const once = () => dispatch(ctx, at);
      const result = await (gate ? gate.run(once, request.signal) : once()).catch(gateClosed(key));
      if (!result.retry) return settle(ctx, key, result, record);
      await ctx.clock.sleep(result.delay, request.signal);
    }
  }
  return {
    driver: options.driver,
    call,
    breakerState: (service, model) => breakerFor(`${companyOf(model)}:${service}`).state,
    gate: gateFor,
  };
}
