import type { Draft, GateResult } from "../gates/types.ts";
import { type Checker, type Company, companyOf, refuseOwnCompany } from "../judges/company.ts";
import type { AccuracyCheck } from "../judges/paid-judges.ts";
import { MODEL_CHOICE } from "../models.ts";
import type { CellPorts, Take, Upstream } from "./types.ts";

const WRITER = MODEL_CHOICE.scriptWriter.model;
const CHECKER = MODEL_CHOICE.scriptAccuracyJudge.model;

const gate = (name: string, pass: boolean): GateResult => ({
  gate: name,
  pass,
  detail: `${name} detail`,
  evidence: [],
});

const meta = {
  kind: "topic" as const,
  lessonItemId: "E::ion",
  term: "ion",
  model: WRITER,
  band: { aim: 70, cap: 100 },
};

const FAILING_WORDS = ["LONG", "WRONG", "HEAVY", "TYPE"] as const;
const GATE_FOR: Record<(typeof FAILING_WORDS)[number], string> = {
  [FAILING_WORDS[0]]: "length",
  [FAILING_WORDS[1]]: "accuracy",
  [FAILING_WORDS[2]]: "workingMemory",
  [FAILING_WORDS[3]]: "elements",
};

interface Harness {
  drafts: string[];
  edit: (script: string, round: number) => string;
  exampleOverride?: string;
  checkBudget?: () => void;
  answeredBy?: (model: string) => Company;
  standInChecker?: boolean;
  pairing?: { writer: string; checker: string };
  mayRepair?: () => Promise<boolean>;
  repaired?: () => Promise<void>;
  upstream?: Upstream;
}

function harness(opts: Harness) {
  const calls = {
    generate: [] as Array<{ dossier: string | null; model: string }>,
    edits: [] as string[][],
    checks: [] as AccuracyCheck[],
  };
  let edits = 0;
  const take = (script: string, madeBy: Company): Take => ({
    raw: `${script}\n<!-- lea-cases {"examples": []} -->`,
    draft: { script, examples: [], validCaseList: true, wordCount: script.split(" ").length },
    madeBy,
  });
  const answeredBy = opts.answeredBy ?? ((model: string) => companyOf(model, "test writer"));
  const failing = (draft: Draft, words: readonly (typeof FAILING_WORDS)[number][]) =>
    words.map((word) => gate(GATE_FOR[word], !draft.script.includes(word)));
  const ports: CellPorts = {
    meta,
    cap: 100,
    pairing: opts.pairing ?? { writer: WRITER, checker: CHECKER },
    generate: async (dossier, model) => {
      calls.generate.push({ dossier, model });
      const next = opts.drafts.shift();
      if (next === undefined) throw new Error("harness: no draft queued");
      return take(next, answeredBy(model));
    },
    edit: async (from, fixes) => {
      calls.edits.push(fixes);
      edits++;
      return { ...take(opts.edit(from.draft.script, edits), "anthropic"), madeBy: from.madeBy };
    },
    deterministicGates: (draft) => [...failing(draft, ["LONG"]), gate("exampleCount", false)],
    paidGates: async (draft, check) => {
      refuseOwnCompany(check.writer, check.checkerModel);
      calls.checks.push(check);
      const checkedBy: Checker = opts.standInChecker
        ? "stand-in"
        : companyOf(check.checkerModel, "test checker");
      return {
        gates: [...failing(draft, ["WRONG", "HEAVY", "TYPE"]), gate("exampleFit", false)],
        checkedBy,
      };
    },
    isBlocking: (g) => g.gate !== "exampleCount" && g.gate !== "exampleFit",
    directiveFor: (g) => `fix ${g.gate}`,
    ...(opts.exampleOverride ? { exampleOverride: opts.exampleOverride } : {}),
    ...(opts.checkBudget ? { checkBudget: opts.checkBudget } : {}),
    ...(opts.mayRepair ? { mayRepair: opts.mayRepair } : {}),
    ...(opts.repaired ? { repaired: opts.repaired } : {}),
    ...(opts.upstream ? { upstream: opts.upstream } : {}),
  };
  return { ports, calls };
}

export { CHECKER, harness, WRITER };
