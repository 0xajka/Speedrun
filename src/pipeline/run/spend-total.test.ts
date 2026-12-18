import { describe, expect, it } from "vitest";
import { runTotal, type SpendRow } from "./spend-total.ts";

const tokens = (overrides: Partial<SpendRow>): SpendRow => ({
  vendor: "openai",
  unit: "token",
  quantity: 0,
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  batch: false,
  costMicroUsd: null,
  ...overrides,
});

describe("runTotal", () => {
  it("adds priced calls at their recorded cost and stand-ins at zero", () => {
    expect(
      runTotal([
        tokens({ costMicroUsd: 1_500_000 }),
        tokens({ costMicroUsd: 0 }),
        tokens({ costMicroUsd: 250 }),
      ]),
    ).toEqual({ spentMicroUsd: 1_500_250, unpricedCalls: 0 });
  });

  it("prices a call with an unknown price at its company's dearest model, never as free", () => {
    const call = { inputTokens: 100_000, outputTokens: 10_000 };
    expect(runTotal([tokens(call)])).toEqual({ spentMicroUsd: 1_200_000, unpricedCalls: 1 });
    expect(runTotal([tokens({ ...call, batch: true })]).spentMicroUsd).toBe(600_000);
    expect(runTotal([tokens({ vendor: "mistral", inputTokens: 1_000_000 })]).spentMicroUsd).toBe(
      500_000,
    );
  });

  it("prices an unknown company's call at the dearest model in the table", () => {
    expect(runTotal([tokens({ vendor: null, inputTokens: 1_000_000 })])).toEqual({
      spentMicroUsd: 16_000_000,
      unpricedCalls: 1,
    });
  });

  it("prices a unit call by the unit, and counts a unit nobody prices as without limit", () => {
    expect(runTotal([tokens({ unit: "minute", quantity: 10 })]).spentMicroUsd).toBe(60_000);
    expect(runTotal([tokens({ unit: "furlong", quantity: 1 })]).spentMicroUsd).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});
