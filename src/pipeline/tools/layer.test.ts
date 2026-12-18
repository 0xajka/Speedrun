import { describe, expect, it } from "vitest";
import type { CostEvent } from "../cost/cost-event.ts";
import type { ModelRequest, ModelResponse } from "../model/types.ts";
import { createBreaker } from "./breaker.ts";
import { virtualClock } from "./clock.ts";
import { ProviderWaitingError, sortFailure } from "./failure.ts";
import { backoffMs, createToolLayer, type ProviderAlert, RETRY_POLICY } from "./layer.ts";
import { modelTool } from "./model.ts";
import { ProviderError, providerErrorFrom } from "./provider-error.ts";

const WRITER = "anthropic/claude-fable-5.2";
const CHECKER = "openai/gpt-6.2-astra";
const ask = (model: string): ModelRequest => ({
  agent: model === WRITER ? "scriptWriter" : "scriptAccuracyJudge",
  model,
  system: "s",
  user: "u",
  maxTokens: 10,
  label: "layer",
});
const reply = (model: string): ModelResponse => ({
  text: "ok",
  stopReason: "end_turn",
  model,
  usage: { inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0 },
});

const overloaded = () => new ProviderError("anthropic", 529, "overloaded");
const timeout = () => Object.assign(new Error("timed out"), { name: "TimeoutError" });

function failing(failures: () => Error, times: number) {
  let calls = 0;
  const runner = async (request: ModelRequest) => {
    calls += 1;
    if (calls <= times) throw failures();
    return reply(request.model);
  };
  return { runner, calls: () => calls };
}

function setUp() {
  const clock = virtualClock();
  const alerts: ProviderAlert[] = [];
  const events: CostEvent[] = [];
  const layer = createToolLayer({
    driver: "gateway",
    unknownPrice: "record",
    clock,
    random: () => 1,
    alert: (alert) => alerts.push(alert),
  });
  return { clock, alerts, events, layer, record: (event: CostEvent) => events.push(event) };
}

describe("sortFailure", () => {
  it.each([
    ["a rate limit", new ProviderError("x", 429, ""), "willPass"],
    ["an overload", new ProviderError("x", 529, ""), "willPass"],
    ["a server error", new ProviderError("x", 503, ""), "willPass"],
    ["a request timeout", new ProviderError("x", 408, ""), "willPass"],
    ["a timeout", timeout(), "willPass"],
    [
      "a driver error it marks retryable",
      Object.assign(new Error("x"), { retryable: true }),
      "willPass",
    ],
    ["a bad request", new ProviderError("x", 400, ""), "willNotPass"],
    ["a bad key", new ProviderError("x", 401, ""), "willNotPass"],
    ["billing", new ProviderError("x", 402, ""), "willNotPass"],
    ["not found", new ProviderError("x", 404, ""), "willNotPass"],
    ["too large", new ProviderError("x", 413, ""), "willNotPass"],
    ["a plain bug", new TypeError("x is undefined"), "willNotPass"],
    [
      "our spend limit",
      new ProviderError("x", 429, "", { code: "enforced_spend_limit_reached" }),
      "spendLimit",
    ],
  ])("sorts %s", (_label, error, kind) => {
    expect(sortFailure(error).kind).toBe(kind);
  });

  it("reads retry-after and the error code from a provider's answer", async () => {
    const answer = new Response('{"error":{"type":"enforced_spend_limit_reached"}}', {
      status: 429,
      headers: { "retry-after": "12" },
    });
    const error = await providerErrorFrom("anthropic", answer, 0);
    expect(error).toMatchObject({ status: 429, retryAfterMs: 12_000 });
    expect(sortFailure(error).kind).toBe("spendLimit");
    const dated = new Response("", {
      status: 503,
      headers: { "retry-after": new Date(30_000).toUTCString() },
    });
    expect((await providerErrorFrom("openai", dated, 0)).retryAfterMs).toBe(30_000);
  });
});

describe("tool layer retries", () => {
  it.each([
    ["overloads", overloaded],
    ["timeouts", timeout],
  ])("retries %s with doubling waits spread at random, then answers", async (_label, error) => {
    const { clock, layer, record, events } = setUp();
    const provider = failing(error, 3);
    const answer = await modelTool(layer, provider.runner, record)(ask(WRITER));
    expect(answer.text).toBe("ok");
    expect(provider.calls()).toBe(4);
    expect(clock.slept).toEqual([5_000, 10_000, 20_000]);
    expect(events.map((event) => event.outcome)).toEqual([
      "unresolved",
      "unresolved",
      "unresolved",
      "answered",
    ]);
  });

  it("spreads each wait over the whole window (full jitter)", () => {
    expect(backoffMs(1, RETRY_POLICY, () => 0)).toBe(0);
    expect(backoffMs(3, RETRY_POLICY, () => 0.5)).toBe(10_000);
    expect(backoffMs(9, RETRY_POLICY, () => 0.999_999)).toBe(59_999);
  });

  it("never retries an error that will not pass, and alerts operations", async () => {
    const { alerts, layer, record } = setUp();
    const provider = failing(() => new ProviderError("anthropic", 401, "bad key"), 1);
    await expect(modelTool(layer, provider.runner, record)(ask(WRITER))).rejects.toThrow(/401/);
    expect(provider.calls()).toBe(1);
    expect(alerts).toMatchObject([{ kind: "willNotPass", key: "anthropic:chat" }]);
  });

  it("does not retry a call its caller aborted", async () => {
    const { layer, record } = setUp();
    const controller = new AbortController();
    const runner = async () => {
      controller.abort(new Error("cancelled"));
      throw overloaded();
    };
    const request = { ...ask(WRITER), signal: controller.signal };
    await expect(modelTool(layer, runner, record)(request)).rejects.toThrow(/529/);
  });
});

describe("tool layer breaker", () => {
  it("opens after five failed calls in a row and makes the job wait for a test call", async () => {
    const { clock, layer, record, alerts } = setUp();
    const provider = failing(overloaded, 5);
    const run = modelTool(layer, provider.runner, record);
    const waited = run(ask(WRITER));
    await expect(waited).rejects.toBeInstanceOf(ProviderWaitingError);
    const wakeAt = clock.now() + 60_000;
    await expect(waited).rejects.toMatchObject({ key: "anthropic:chat", wakeAt });
    expect(provider.calls()).toBe(5);
    expect(alerts.map((alert) => alert.kind)).toEqual(["waiting"]);
    await expect(run(ask(WRITER))).rejects.toBeInstanceOf(ProviderWaitingError);
    expect(provider.calls()).toBe(5);
    await clock.sleep(wakeAt - clock.now());
    expect((await run(ask(WRITER))).text).toBe("ok");
    expect(layer.breakerState("chat", WRITER)).toBe("closed");
  });

  it("keeps one breaker per provider and service, so other work carries on", async () => {
    const { layer, record } = setUp();
    const down = failing(overloaded, 99);
    await expect(modelTool(layer, down.runner, record)(ask(WRITER))).rejects.toBeInstanceOf(
      ProviderWaitingError,
    );
    const checker = modelTool(layer, async (request) => reply(request.model), record);
    expect((await checker(ask(CHECKER))).text).toBe("ok");
    expect(layer.breakerState("chat", WRITER)).toBe("open");
    expect(layer.breakerState("chat", CHECKER)).toBe("closed");
    expect(layer.breakerState("embeddings", WRITER)).toBe("closed");
  });
});

describe("a call the price table cannot price", () => {
  it("records an estimated price and raises an unpriced alert outside test", async () => {
    const { alerts, events, layer, record } = setUp();
    const runner = modelTool(layer, async () => reply("claude-opus-4-8"), record);
    await runner(ask("claude-opus-4-8"));
    expect(events).toMatchObject([
      { model: "claude-opus-4-8", usd: expect.closeTo(0.000048, 9), priced: false },
    ]);
    expect(alerts).toMatchObject([
      { kind: "unpriced", key: "claude-opus-4-8:chat", reason: expect.stringMatching(/no price/) },
    ]);
  });

  it("throws in test and raises no alert", async () => {
    const alerts: ProviderAlert[] = [];
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "throw",
      alert: (alert) => alerts.push(alert),
    });
    const runner = modelTool(
      layer,
      async () => reply("claude-opus-4-8"),
      () => undefined,
    );
    await expect(runner(ask("claude-opus-4-8"))).rejects.toThrow(/no price/);
    expect(alerts).toEqual([]);
  });
});

describe("concurrent provider calls", () => {
  it("applies retry-after before a queued call enters its slot", async () => {
    const clock = virtualClock();
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "throw",
      clock,
      ceilingFor: () => 1,
      retry: { tries: 1, baseMs: 0, capMs: 0 },
    });
    const sent: number[] = [];
    const run = modelTool(
      layer,
      async (req) => {
        sent.push(clock.now());
        if (sent.length === 1)
          throw new ProviderError("vendor", 429, "wait", { retryAfterMs: 300 });
        return reply(req.model);
      },
      () => undefined,
    );
    await Promise.allSettled([run(ask(WRITER)), run(ask(WRITER))]);
    expect(sent).toEqual([0, 300]);
  });

  it("keeps a breaker open when an earlier admitted send answers late", async () => {
    const clock = virtualClock();
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "throw",
      clock,
      ceilingFor: () => 8,
      breaker: { failuresToOpen: 1, probeEveryMs: 100 },
    });
    let start = () => {};
    let end = () => {};
    const started = new Promise<void>((r) => {
      start = r;
    });
    const finish = new Promise<void>((r) => {
      end = r;
    });
    const slow = modelTool(
      layer,
      async (req) => {
        start();
        await finish;
        return reply(req.model);
      },
      () => undefined,
    )(ask(WRITER));
    await started;
    const run = modelTool(layer, failing(overloaded, 1).runner, () => undefined);
    await expect(run(ask(WRITER))).rejects.toBeInstanceOf(ProviderWaitingError);
    end();
    await slow;
    await expect(run(ask(WRITER))).rejects.toBeInstanceOf(ProviderWaitingError);
  });

  it("replaces an expired probe and ignores its late result", () => {
    const breaker = createBreaker({ failuresToOpen: 1, probeEveryMs: 10 });
    const first = breaker.admit(0);
    if (!first.send) throw new Error("initial call refused");
    breaker.failed(0, first.generation);
    const stale = breaker.admit(10);
    const current = breaker.admit(20);
    if (!stale.send || !current.send) throw new Error("probe refused");
    breaker.succeeded(stale.generation);
    expect(breaker.state).toBe("probing");
    breaker.release(21, current.generation);
    expect(breaker.admit(30).send).toBe(false);
    expect(breaker.admit(31).send).toBe(true);
  });
  it("releases a probe after a permanent refusal", async () => {
    const clock = virtualClock();
    const layer = createToolLayer({
      driver: "gateway",
      unknownPrice: "throw",
      clock,
      breaker: { failuresToOpen: 1, probeEveryMs: 10 },
    });
    const run = (runner: Parameters<typeof modelTool>[1]) =>
      modelTool(layer, runner, () => undefined)(ask(WRITER));
    await expect(run(failing(overloaded, 1).runner)).rejects.toBeInstanceOf(ProviderWaitingError);
    await clock.sleep(10);
    await expect(
      run(failing(() => new ProviderError("vendor", 400, "bad"), 1).runner),
    ).rejects.toThrow(/400/);
    await clock.sleep(10);
    await expect(run(async (req) => reply(req.model))).resolves.toMatchObject({ text: "ok" });
  });
});
