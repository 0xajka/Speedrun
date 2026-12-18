import { SameCompanyCheckError } from "../judges/company.ts";
import { InvalidModelReply, ModelRefusal } from "../llm/reply.ts";
import { diagnose, failureDossier, heldOutDetail, standingOverrideFix } from "./dossier.ts";
import { type Evaluation, evaluateTake } from "./evaluate.ts";
import { type Judged, judged, type Ladder, type RepairStep, repairStep } from "./ladder.ts";
import { sendBack } from "./send-back.ts";
import type { CellPorts, HeldOutReason, HistoryRow, RepairOutcome, Take } from "./types.ts";

const failureOf = (evaluation: Evaluation) =>
  evaluation.blocking
    .map((g) => g.gate)
    .sort()
    .join(" + ");

const countWords = (script: string) => script.split(/\s+/).filter(Boolean).length;

async function attempt(
  ladder: Ladder,
  checkerModel: string,
  make: () => Promise<Take>,
  row: (result: Judged) => HistoryRow,
): Promise<void> {
  ladder.ports.checkBudget?.();
  const take = await make();
  const evaluation = await evaluateTake(ladder.ports, take, checkerModel);
  ladder.take = take;
  ladder.evaluation = evaluation;
  ladder.history.push(row(judged(take, evaluation)));
}

async function untilSameFailureTwice(ladder: Ladder, step: RepairStep): Promise<void> {
  const seen = new Set<string>();
  while (!ladder.evaluation.done) {
    const before = ladder.take.draft.script;
    if (!(await repairStep(ladder, step))) return;
    const failure = failureOf(ladder.evaluation);
    if (seen.has(failure) || ladder.take.draft.script === before) return;
    seen.add(failure);
  }
}

function edit(ladder: Ladder): Promise<void> {
  const { ports } = ladder;
  const standing = ports.exampleOverride ? [standingOverrideFix(ports.exampleOverride)] : [];
  ladder.rounds++;
  const from = ladder.take;
  const fixes = [...standing, ...ladder.evaluation.blocking.map((g) => ports.directiveFor(g))];
  return attempt(
    ladder,
    ports.pairing.checker,
    () => ports.edit(from, fixes),
    (result) => ({
      stage: "edit",
      ...ports.meta,
      round: ladder.rounds,
      regen: ladder.regens,
      fixes,
      ...result,
    }),
  );
}

function regenerate(ladder: Ladder): Promise<void> {
  const { ports } = ladder;
  ladder.regens++;
  const maxRegens = ports.format === "short-video" ? SHORT_VIDEO_EDITS.length - 1 : undefined;
  const dossier = failureDossier(ladder.evaluation.blocking, ladder.regens, maxRegens);
  return attempt(
    ladder,
    ports.pairing.checker,
    () => ports.generate(dossier, ports.pairing.writer),
    (result) => ({
      stage: "regen-draft",
      ...ports.meta,
      round: ladder.rounds,
      regen: ladder.regens,
      rewriteLesson: true,
      ...result,
    }),
  );
}

const SHORT_VIDEO_EDITS = [6, 4, 4] as const;

async function repairShortVideo(ladder: Ladder): Promise<void> {
  if (ladder.evaluation.done) return;
  for (const [regen, limit] of SHORT_VIDEO_EDITS.entries()) {
    if (regen > 0 && !(await repairStep(ladder, regenerate))) return;
    for (let round = 1; round <= limit; round++) {
      const before = ladder.take.draft.script;
      if (!(await repairStep(ladder, edit))) return;
      if (round > 1 && before === ladder.take.draft.script) break;
    }
  }
}

async function otherWriter(ladder: Ladder): Promise<void> {
  const { ports } = ladder;
  const writerModel = ports.pairing.checker;
  const checkerModel = ports.pairing.writer;
  const row = (result: Judged, refused: string | null): HistoryRow => ({
    stage: "other-writer",
    ...ports.meta,
    round: ladder.rounds,
    regen: ladder.regens,
    writerModel,
    checkerModel,
    refused,
    ...result,
  });
  try {
    await untilSameFailureTwice(ladder, () => {
      ladder.regens++;
      const dossier = failureDossier(ladder.evaluation.blocking, ladder.regens);
      return attempt(
        ladder,
        checkerModel,
        () => ports.generate(dossier, writerModel),
        (result) => row(result, null),
      );
    });
  } catch (error) {
    if (!(error instanceof SameCompanyCheckError)) throw error;
    ladder.refused = error.message;
    ladder.history.push(row(judged(ladder.take, ladder.evaluation), error.message));
  }
}

const LADDER: readonly RepairStep[] = [
  (ladder) => untilSameFailureTwice(ladder, edit),
  (ladder) => untilSameFailureTwice(ladder, regenerate),
  sendBack,
  otherWriter,
];

function outcome(ladder: Ladder): RepairOutcome {
  const { take, evaluation, rounds, regens, history } = ladder;
  const routes = history.flatMap((row) => (row.stage === "send-back" ? row.routes : []));
  const base = { final: take, rounds, regens, gates: evaluation.gates, history, routes };
  const finalRow = (heldOut: string | null): HistoryRow => ({
    stage: "final",
    ...ladder.ports.meta,
    final: true,
    converged: evaluation.done,
    rounds,
    regens,
    heldOut,
    ...judged(take, evaluation),
    wordCount: countWords(take.draft.script),
  });
  if (evaluation.done) {
    if (history.length > 1) history.push(finalRow(null));
    return { ...base, status: "passed", checkedBy: evaluation.checkedBy };
  }
  const detail =
    ladder.ports.format === "short-video"
      ? `not converged after ${rounds} edit round(s) and ${regens} regeneration(s); ${heldOutDetail(evaluation.blocking, [], null)}`
      : heldOutDetail(evaluation.blocking, diagnose(evaluation.blocking), ladder.refused);
  const reason = ladder.atCeiling
    ? "run ceiling"
    : ladder.handedBack
      ? "sent back"
      : "failed every check";
  history.push(finalRow(`${reason}: ${detail}`));
  return { ...base, status: "heldOut", reason, detail, checkedBy: evaluation.checkedBy };
}

async function initialTake(ports: CellPorts): Promise<Take> {
  ports.checkBudget?.();
  return ports.initial ?? ports.generate(null, ports.pairing.writer);
}

async function startLadder(ports: CellPorts, first: Take, alternate = false): Promise<Ladder> {
  const evaluation = await evaluateTake(
    ports,
    first,
    alternate ? ports.pairing.writer : ports.pairing.checker,
  ).finally(async () => {
    if (alternate) await ports.repaired?.();
  });
  return {
    ports,
    take: first,
    evaluation,
    rounds: 0,
    regens: 0,
    refused: null,
    atCeiling: false,
    handedBack: false,
    history: [
      alternate
        ? {
            stage: "other-writer",
            ...ports.meta,
            round: 0,
            regen: 0,
            writerModel: ports.pairing.checker,
            checkerModel: ports.pairing.writer,
            refused: null,
            ...judged(first, evaluation),
          }
        : { stage: "draft", round: 0, regen: 0, raw: first.raw, ...judged(first, evaluation) },
    ],
  };
}

async function repairCourse(ports: CellPorts): Promise<RepairOutcome> {
  let alternate = false;
  let first: Take;
  try {
    first = await initialTake(ports);
  } catch (error) {
    if (!(error instanceof ModelRefusal && error.agent === "scriptWriter")) throw error;
    alternate = true;
    ports.checkBudget?.();
    if (ports.mayRepair && !(await ports.mayRepair())) {
      return emptyHoldout(
        "run ceiling",
        "The run reached its ceiling before the alternate writer.",
      );
    }
    try {
      first = await ports.generate(null, ports.pairing.checker);
    } catch (error) {
      await ports.repaired?.();
      throw error;
    }
  }
  const ladder = await startLadder(ports, first, alternate);
  for (const step of LADDER) {
    if (ladder.evaluation.done || ladder.atCeiling || ladder.handedBack) break;
    if (alternate && step !== otherWriter) continue;
    try {
      await step(ladder);
    } catch (error) {
      if (
        !(
          error instanceof ModelRefusal &&
          (error.agent === "scriptWriter" || error.agent === "surgicalEditor")
        ) ||
        step === otherWriter
      )
        throw error;
      alternate = true;
    }
  }
  return outcome(ladder);
}

export async function repairCell(ports: CellPorts): Promise<RepairOutcome> {
  if (ports.format === "short-video") {
    const first = await initialTake(ports);
    const ladder = await startLadder(ports, first);
    await repairShortVideo(ladder);
    return outcome(ladder);
  }
  try {
    return await repairCourse(ports);
  } catch (error) {
    if (!(error instanceof ModelRefusal || error instanceof InvalidModelReply)) throw error;
    const reason =
      error instanceof InvalidModelReply
        ? "invalid model reply"
        : error.agent === "scriptWriter"
          ? "the model declined"
          : "could not be checked";
    return emptyHoldout(reason, error.message);
  }
}

function emptyHoldout(reason: HeldOutReason, detail: string): RepairOutcome {
  return {
    status: "heldOut",
    reason,
    detail,
    checkedBy: null,
    final: null,
    gates: [],
    rounds: 0,
    regens: 0,
    history: [],
    routes: [],
  };
}
