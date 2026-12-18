import type { GateResult } from "../gates/types.ts";
import { MODEL_CHOICE } from "../models.ts";
import { sha256 } from "./inputs-hash.ts";
import { type CellFinal, type CellRecord, emptyLedger, type StoredCell } from "./types.ts";

export const gate = (name: string, pass: boolean, detail = ""): GateResult => ({
  gate: name,
  pass,
  detail,
  evidence: [],
});

export function fixtureFinal(overrides: Partial<CellFinal> = {}): CellFinal {
  return {
    converged: true,
    rounds: 0,
    regens: 0,
    script: "Alpha is a thing.",
    raw: "Alpha is a thing.",
    wordCount: 4,
    gates: [gate("length", true), gate("accuracy", true), gate("outputScreen", true)],
    screenedScriptSha256: sha256(overrides.script ?? "Alpha is a thing."),
    ...overrides,
  };
}

export function fixtureRecord(overrides: Partial<CellRecord> = {}): CellRecord {
  return {
    model: MODEL_CHOICE.scriptWriter.model,
    judgeModels: ["judge"],
    madeBy: "anthropic",
    checkedBy: "stand-in",
    checkerModel: MODEL_CHOICE.scriptAccuracyJudge.model,
    cap: 100,
    history: [],
    final: fixtureFinal(),
    escalation: null,
    cost: { ...emptyLedger(), usd: 0.5, inputTokens: 100, outputTokens: 50, calls: 3 },
    ...overrides,
  };
}

export function fixtureStored(overrides: Partial<StoredCell> = {}): StoredCell {
  return {
    id: "T-1.A::alpha",
    kind: "topic",
    lessonId: "T-1.A",
    unit: 1,
    term: "alpha",
    position: 1,
    ...fixtureRecord(),
    inputsHash: "h1",
    promptSha256: "p1",
    prompt: { system: "s", user: "u" },
    startedAt: "2026-12-02T00:00:00.000Z",
    finishedAt: "2026-12-02T00:00:02.000Z",
    ms: 2000,
    error: null,
    ...overrides,
  };
}
