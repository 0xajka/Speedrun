import { describe, expect, it } from "vitest";
import type { Draft, GateResult } from "../gates/types.ts";
import type { AccuracyCheck } from "../judges/paid-judges.ts";
import { evaluateTake } from "./evaluate.ts";

const draft: Draft = { script: "S", examples: [], validCaseList: true, wordCount: 1 };
const take = { raw: "S", draft, madeBy: "anthropic" as const };
const CHECKER = "openai/gpt-6.2-astra";
const gate = (name: string, pass: boolean): GateResult => ({
  gate: name,
  pass,
  detail: name,
  evidence: [],
});
const advisory = new Set(["exampleCount", "exampleFit"]);

function ports(deterministic: GateResult[], paid: GateResult[]) {
  const checks: AccuracyCheck[] = [];
  return {
    deterministicGates: () => deterministic,
    paidGates: async (_: Draft, check: AccuracyCheck) => {
      checks.push(check);
      return { gates: paid, checkedBy: "openai" as const };
    },
    isBlocking: (g: GateResult) => !advisory.has(g.gate),
    paidCalls: () => checks.length,
    checks,
  };
}

describe("evaluateDraft", () => {
  it("skips the paid judges only when the marker is missing (a truncated draft)", async () => {
    const p = ports([gate("length", false), gate("marker", false)], [gate("accuracy", true)]);
    const result = await evaluateTake(p, take, CHECKER);
    expect(p.paidCalls()).toBe(0);
    expect(result).toMatchObject({ done: false, paidSkipped: true, checkedBy: null });
    expect(result.blocking.map((g) => g.gate)).toEqual(["length", "marker"]);
  });

  it("still runs the paid judges past a blocking free failure, so every fix lands together", async () => {
    const p = ports([gate("length", false), gate("marker", true)], [gate("accuracy", false)]);
    const result = await evaluateTake(p, take, CHECKER);
    expect(p.checks).toEqual([{ writer: "anthropic", checkerModel: CHECKER }]);
    expect(result).toMatchObject({ done: false, paidSkipped: false, checkedBy: "openai" });
    expect(result.blocking.map((g) => g.gate)).toEqual(["length", "accuracy"]);
  });

  it("runs the paid judges past an advisory deterministic failure", async () => {
    const p = ports(
      [gate("exampleCount", false)],
      [gate("accuracy", true), gate("exampleFit", false)],
    );
    const result = await evaluateTake(p, take, CHECKER);
    expect(p.paidCalls()).toBe(1);
    expect(result.done).toBe(true);
    expect(result.gates.map((g) => g.gate)).toEqual(["exampleCount", "accuracy", "exampleFit"]);
  });

  it("is not done while a paid gate blocks", async () => {
    const result = await evaluateTake(ports([], [gate("elements", false)]), take, CHECKER);
    expect(result).toMatchObject({ done: false, paidSkipped: false });
  });
});
