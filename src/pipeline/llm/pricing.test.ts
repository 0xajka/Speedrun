import { describe, expect, it } from "vitest";
import type { ModelResponse } from "../model/types.ts";
import { priceUnitsUsd, priceUsd } from "./pricing.ts";

const usage = (inputTokens: number, outputTokens: number, cacheRead = 0, cacheWrite = 0) => ({
  inputTokens,
  outputTokens,
  cacheReadTokens: cacheRead,
  cacheWriteTokens: cacheWrite,
});

const stored = (model: string, tokens: ReturnType<typeof usage>): ModelResponse => ({
  text: "stored answer",
  stopReason: "end_turn",
  model,
  usage: tokens,
});

describe("pricing's done-when prices", () => {
  it("prices 1M input + 1M output on claude-fable-5-2 at $48.00 live and $24.00 in batch", () => {
    expect(priceUsd("claude-fable-5-2", usage(1_000_000, 1_000_000))).toBeCloseTo(48);
    expect(priceUsd("claude-fable-5-2", usage(1_000_000, 1_000_000), { batch: true })).toBeCloseTo(
      24,
    );
  });

  it("prices 1M cache-read tokens on claude-fable-5-2 at $0.20", () => {
    expect(priceUsd("claude-fable-5-2", usage(0, 0, 1_000_000))).toBeCloseTo(0.2);
  });

  it("prices 1M input + 1M output on gpt-6.2-astra at $48.00 across prompts under 272,000 tokens", () => {
    const fourCalls = [1, 2, 3, 4].map((call) => {
      const usd = priceUsd("gpt-6.2-astra", usage(250_000, 250_000));
      if (usd === null) throw new Error(`call ${call} was not priced`);
      return usd;
    });
    expect(fourCalls.reduce((sum, usd) => sum + usd, 0)).toBeCloseTo(48);
  });

  it("prices 1M tokens on text-embedding-3-small at $0.02", () => {
    expect(priceUsd("text-embedding-3-small", usage(1_000_000, 0))).toBeCloseTo(0.02);
  });

  it("prices 1,000 searches through the gateway's Exa tool at $7.00", () => {
    expect(priceUnitsUsd("exa/search", "request", 1000)).toBeCloseTo(7);
  });

  it("prices 1,000,000 Cartesia characters at $39.20, the Startup plan's rate", () => {
    expect(priceUnitsUsd("sonic-3.6", "character", 1_000_000)).toBeCloseTo(39.2);
  });
});

describe("one stored call per provider", () => {
  it("prices an Anthropic call with cache reads from the table", () => {
    const call = stored("anthropic/claude-fable-5.2", usage(12_000, 3_000, 40_000));
    expect(priceUsd(call.model, call.usage)).toBeCloseTo(
      (12_000 * 8 + 3_000 * 40 + 40_000 * 0.2) / 1_000_000,
      9,
    );
  });

  it("prices an OpenAI checker call in batch at half the live rate", () => {
    const call = stored("openai/gpt-6.2-astra", usage(20_000, 1_500));
    expect(priceUsd(call.model, call.usage, { batch: true })).toBeCloseTo(
      ((20_000 * 8 + 1_500 * 40) / 1_000_000) * 0.5,
      9,
    );
  });

  it("prices a Mistral standby call live", () => {
    const call = stored("mistral/mistral-large-3", usage(5_000, 800));
    expect(priceUsd(call.model, call.usage)).toBeCloseTo((5_000 * 0.5 + 800 * 1.5) / 1_000_000, 9);
  });

  it("prices Exa searches per request", () => {
    expect(priceUnitsUsd("exa/search", "request", 3)).toBeCloseTo((3 * 7) / 1000, 9);
  });

  it("prices a Cartesia narration per character", () => {
    expect(priceUnitsUsd("sonic-3.6", "character", 580)).toBeCloseTo((580 * 49) / 1_250_000, 9);
  });
});

describe("what the table does not price", () => {
  it("matches no price by the start of a model id", () => {
    for (const model of [
      "claude-fable-5-2-20261201",
      "claude-fable-5",
      "claude-opus-5",
      "anthropic/claude-opus-5.5-preview",
      "gpt-6.2-astra-mini",
      "text-embedding-3",
    ]) {
      expect(priceUsd(model, usage(1, 1)), model).toBeNull();
    }
  });

  it("returns null for a model with no rows", () => {
    expect(priceUsd("claude-opus-4-8", usage(1, 1))).toBeNull();
  });

  it("returns null when a call uses a unit its model has no price for", () => {
    expect(priceUsd("claude-fable-5-2", usage(1, 1, 0, 1))).toBeNull();
    expect(priceUsd("claude-haiku-5-5", usage(1, 1, 1))).toBeNull();
  });

  it("returns null for batch on a model the gateway runs live only", () => {
    expect(priceUsd("mistral-large-3", usage(1, 1), { batch: true })).toBeNull();
  });

  it("prices a gpt-6.2-astra prompt over 272,000 tokens at double every rate", () => {
    expect(priceUsd("gpt-6.2-astra", usage(272_000, 10_000))).toBeCloseTo(2.576, 9);
    expect(priceUsd("gpt-6.2-astra", usage(272_001, 10_000))).toBeCloseTo(5.152016, 9);
    expect(priceUsd("gpt-6.2-astra", usage(300_000, 1_000_000))).toBeCloseTo(84.8, 9);
    expect(priceUsd("gpt-6.2-astra", usage(300_000, 1_000_000), { batch: true })).toBeCloseTo(
      42.4,
      9,
    );
  });

  it("returns null past a prompt size the table's price holds for", () => {
    expect(priceUsd("claude-haiku-5-5", usage(100_000, 1))).not.toBeNull();
    expect(priceUsd("claude-haiku-5-5", usage(100_001, 1))).toBeNull();
  });
});

describe("combined discounts and unit pricing", () => {
  it.each([
    ["claude-fable-5-2", 8, 40, 0.2],
    ["claude-opus-5-5", 4, 20, 0.2],
    ["claude-sonnet-5-5", 2, 10, 0.1],
    ["gpt-6.2-astra", 8, 40, 0.4],
  ] as const)(
    "prices %s input, output and cache reads together in batch",
    (model, input, output, read) => {
      expect(priceUsd(model, usage(100_000, 100_000, 100_000), { batch: true })).toBeCloseTo(
        (input + output + read) * 0.05,
        9,
      );
    },
  );
  it("applies the Astra long-prompt rate when cached tokens push a batch over the threshold", () => {
    expect(priceUsd("gpt-6.2-astra", usage(200_000, 1, 72_001), { batch: true })).toBeCloseTo(
      (200_000 * 8 + 40 + 72_001 * 0.4) / 1_000_000,
      9,
    );
    expect(priceUnitsUsd("gpt-6.2-astra", "inputToken", 272_001)).toBeCloseTo(
      (272_001 * 16) / 1_000_000,
      9,
    );
    expect(priceUnitsUsd("claude-haiku-5-5", "inputToken", 100_001)).toBeNull();
  });
  it("prices a medium 1536x1024 GPT Image 2 image and its alternative token units", () => {
    expect(priceUnitsUsd("gpt-image-2", "image", 1)).toBe(0.041);
    expect(priceUsd("gpt-image-2", usage(1_000_000, 1_000_000))).toBe(35);
    expect(priceUnitsUsd("whisper-1", "minute", 0.5)).toBe(0.003);
  });
});

it("applies the gateway batch rate to OpenAI media and embeddings and refuses unsupported routes", () => {
  for (const [model, unit, price] of [
    ["gpt-image-2", "image", 0.041],
    ["whisper-1", "minute", 0.006],
    ["text-embedding-3-small", "inputToken", 0.02 / 1_000_000],
  ] as const) {
    expect(priceUnitsUsd(model, unit, 1, { batch: true })).toBe(price * 0.5);
  }
  expect(priceUnitsUsd("exa/search", "request", 1, { batch: true })).toBeNull();
  expect(priceUnitsUsd("sonic-3.6", "character", 1, { batch: true })).toBeNull();
  expect(() => priceUnitsUsd("gpt-image-2", "image", -1)).toThrow(/invalid quantity/);
});
