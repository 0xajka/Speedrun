import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelResponse } from "../model/types.ts";
import { virtualClock } from "./clock.ts";
import { ProviderWaitingError } from "./failure.ts";
import { createAdaptiveGate, GateClosedError } from "./gate.ts";
import { createToolLayer } from "./layer.ts";
import { modelTool } from "./model.ts";
import { ProviderError, SPEND_LIMIT_CODE } from "./provider-error.ts";

const MODEL = "anthropic/claude-fable-5.2";
const GATE_KEY = `anthropic:${MODEL}`;
const ask: ModelRequest = {
  agent: "scriptWriter",
  model: MODEL,
  system: "s",
  user: "u",
  maxTokens: 10,
  label: "gate",
};
const reply: ModelResponse = {
  text: "ok",
  stopReason: "end_turn",
  model: MODEL,
  usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
};

function providerAnswering(script: readonly (Error | null)[], clock: { now(): number }) {
  const sentAt: number[] = [];
  let index = 0;
  const runner = async (): Promise<ModelResponse> => {
    sentAt.push(clock.now());
    const next = script[index];
    index += 1;
    if (next) throw next;
    return reply;
  };
  return { runner, sentAt };
}

describe("adaptive gate", () => {
  it("starts at a quarter of its ceiling and adds a slot after each quiet minute", async () => {
    const clock = virtualClock();
    const gate = createAdaptiveGate({ key: "k", ceiling: 8, clock });
    expect(gate.slots).toBe(2);
    gate.succeeded();
    expect(gate.slots).toBe(2);
    await clock.sleep(60_000);
    gate.succeeded();
    expect(gate.slots).toBe(3);
  });

  it("holds a call while every slot is in flight", async () => {
    const clock = virtualClock();
    const gate = createAdaptiveGate({ key: "k", ceiling: 4, clock });
    let release: () => void = () => undefined;
    const held = gate.run(() => new Promise<void>((resolve) => (release = resolve)));
    let secondStarted = false;
    const second = gate.run(async () => {
      secondStarted = true;
    });
    await Promise.resolve();
    expect(gate.inFlight).toBe(1);
    expect(secondStarted).toBe(false);
    release();
    await Promise.all([held, second]);
    expect(secondStarted).toBe(true);
  });

  it("halves on a rate-limit answer from the provider", async () => {
    const clock = virtualClock();
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "record",
      clock,
      random: () => 0,
      ceilingFor: () => 16,
    });
    const gate = layer.gate(MODEL);
    expect(gate?.slots).toBe(4);
    const provider = providerAnswering([new ProviderError("anthropic", 429, "slow down")], clock);
    await modelTool(layer, provider.runner, () => undefined)(ask);
    expect(gate?.slots).toBe(2);
    expect(provider.sentAt).toHaveLength(2);
  });

  it("waits out retry-after: no call is sent inside the wait", async () => {
    const clock = virtualClock(1_000);
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "record",
      clock,
      random: () => 0,
      ceilingFor: () => 4,
    });
    const limited = new ProviderError("anthropic", 429, "slow down", { retryAfterMs: 7_000 });
    const provider = providerAnswering([limited], clock);
    await modelTool(layer, provider.runner, () => undefined)(ask);
    expect(provider.sentAt).toEqual([1_000, 8_000]);
    expect(layer.gate(MODEL)?.pausedUntil).toBe(8_000);
  });

  it("holds every caller of that provider until retry-after has passed", async () => {
    const clock = virtualClock();
    const gate = createAdaptiveGate({ key: GATE_KEY, ceiling: 4, clock });
    gate.rateLimited(30_000);
    let startedAt = -1;
    await gate.run(async () => {
      startedAt = clock.now();
    });
    expect(startedAt).toBe(30_000);
  });

  it("closes on enforced_spend_limit_reached and refuses every later call", async () => {
    const clock = virtualClock();
    const alerts: string[] = [];
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "record",
      clock,
      ceilingFor: () => 4,
      alert: (alert) => alerts.push(alert.kind),
    });
    const capped = new ProviderError("anthropic", 429, `{"error":{"type":"${SPEND_LIMIT_CODE}"}}`, {
      code: SPEND_LIMIT_CODE,
    });
    const provider = providerAnswering([capped], clock);
    const run = modelTool(layer, provider.runner, () => undefined);
    const first = run(ask);
    await expect(first).rejects.toBeInstanceOf(ProviderWaitingError);
    await expect(first).rejects.toMatchObject({ wakeAt: null });
    expect(layer.gate(MODEL)?.closedFor).toContain("returned 429");
    expect(alerts).toEqual(["spendLimit"]);
    await clock.sleep(3_600_000);
    await expect(run(ask)).rejects.toBeInstanceOf(ProviderWaitingError);
    expect(provider.sentAt).toHaveLength(1);
    await expect(layer.gate(MODEL)?.run(async () => "x")).rejects.toBeInstanceOf(GateClosedError);
  });
});
