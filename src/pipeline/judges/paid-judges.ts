import type { Draft, GateResult } from "../gates/types.ts";
import { InvalidModelReply, ModelRefusal } from "../llm/reply.ts";
import type { ModelRunner } from "../model/types.ts";
import { type AccuracyVerdict, runAccuracyJudge } from "./accuracy.ts";
import type { Checker, Writer } from "./company.ts";
import type { JudgeContext } from "./context.ts";
import { elementsUnavailableGate, runElementsJudge } from "./elements.ts";
import { runExampleFitJudge } from "./example-fit.ts";
import { type FutureScan, futureJudgeFailedGate, judgeFutureScan } from "./future-term.ts";
import { JudgeMemo } from "./judge-memo.ts";
import { runWorkingMemoryJudge } from "./working-memory.ts";

export interface AccuracyCheck {
  writer: Writer;
  checkerModel: string;
}

interface PaidVerdict {
  gates: GateResult[];
  checkedBy: Checker;
}

export type PaidGates = (draft: Draft, check: AccuracyCheck) => Promise<PaidVerdict>;

interface Memos {
  judges: JudgeMemo<GateResult>;
  accuracy: JudgeMemo<AccuracyVerdict>;
}

interface PaidJudgeRun {
  llm: ModelRunner;
  context: JudgeContext;
  draft: Draft;
  check: AccuracyCheck;
  futureScans: FutureScan[];
  memos: Memos;
}

async function runPaidJudges(run: PaidJudgeRun): Promise<PaidVerdict> {
  const { llm, context, draft, memos } = run;
  const { models, sourceContent, concept, cell, format } = context;
  const model = models.others;
  const { script, examples, wordCount } = draft;
  const once = (judge: string, extra: unknown, fn: () => Promise<GateResult>) =>
    memos.judges.run({ judge, model, script, sourceContent, extra }, fn);
  const onUnavailable = (fallback: (error: unknown) => GateResult) => (error: unknown) => {
    if (
      format === "short-video" ||
      error instanceof ModelRefusal ||
      error instanceof InvalidModelReply
    )
      throw error;
    return fallback(error);
  };

  const future = run.futureScans.map((scan) =>
    once(`future:${scan.gate.gate}`, scan.hits, () =>
      judgeFutureScan(llm, scan, script, model, format),
    ).catch(onUnavailable((error) => futureJudgeFailedGate(scan, error))),
  );
  const accuracy = checkAccuracy(run);
  const exampleFit = once("exampleFit", examples, () =>
    runExampleFitJudge(llm, { script, examples, sourceContent, model }, format),
  );
  const workingMemory = once("workingMemory", wordCount, () =>
    runWorkingMemoryJudge(llm, { script, wordCount, concept, cell, model }, format),
  );
  const elements = once("elements", examples, () =>
    runElementsJudge(
      llm,
      { script, term: concept.term, declaredCases: examples, cell, model },
      format,
    ),
  ).catch(onUnavailable(elementsUnavailableGate));

  const gates = [
    ...future,
    accuracy.then((checked) => checked.gate),
    exampleFit,
    workingMemory,
    elements,
  ];
  const results = await Promise.allSettled(gates);
  const checkedGates = results.map((result) => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
  return { gates: checkedGates, checkedBy: (await accuracy).checkedBy };
}

function checkAccuracy({ llm, context, draft, check, memos }: PaidJudgeRun) {
  const { sourceContent, workedExample, format } = context;
  const { script } = draft;
  const { checkerModel: model, writer } = check;
  return memos.accuracy.run(
    { judge: "accuracy", model, script, sourceContent, extra: [workedExample, writer] },
    () => runAccuracyJudge(llm, { script, sourceContent, workedExample, model, writer }, format),
  );
}

export function createPaidGates(
  llm: ModelRunner,
  context: JudgeContext,
  futureScans: (draft: Draft) => FutureScan[],
): PaidGates {
  const memos: Memos = { judges: new JudgeMemo(), accuracy: new JudgeMemo() };
  return (draft, check) =>
    runPaidJudges({ llm, context, draft, check, futureScans: futureScans(draft), memos });
}
