import type { ScriptFormat } from "../config.ts";
import { type CostEvent, isStandIn } from "../cost/cost-event.ts";
import type { Cell, Course, CourseLesson, CourseTopic } from "../course/types.ts";
import { runOutputScreen, screenGate } from "../gates/output-screen.ts";
import { charge, type Ledger, newLedger } from "../llm/ledger.ts";
import type { Effort } from "../llm/writer.ts";
import { scriptRepairRunner } from "../model/script-pairing.ts";
import { companyOf } from "../model/stand-ins/checker.ts";
import type { ModelDriverName, ModelRunner } from "../model/types.ts";
import type { ModelFor } from "../models.ts";
import { repairCell } from "../repair/repair-cell.ts";
import type { Pairing, RepairOutcome, Upstream } from "../repair/types.ts";
import { CellFailedError } from "../run/cell-error.ts";
import { sha256 } from "../run/inputs-hash.ts";
import { normalizeParagraphs } from "../run/scripts/script-text.ts";
import type { CellProcessor, CellRecord, CostLedger } from "../run/types.ts";
import { cellPortsFor } from "./cell-ports.ts";

interface ProcessCellDeps {
  format?: ScriptFormat;
  writerEffort?: Effort | undefined;
  mayRepair?: () => Promise<boolean>;
  repaired?: () => Promise<void>;
  upstream?: Upstream;
  driver?: () => ModelDriverName;
  course: () => Course;
  llm: (onCost: (event: CostEvent) => void) => ModelRunner;
  modelFor: ModelFor;
}

function costOf(ledger: Ledger): CostLedger {
  return {
    usd: ledger.usd,
    inputTokens: ledger.inputTokens,
    outputTokens: ledger.outputTokens,
    calls: ledger.calls,
    unpricedCalls: ledger.unpricedCalls,
  };
}

function withSignal(llm: ModelRunner, signal: AbortSignal): ModelRunner {
  return (request) => llm({ ...request, signal });
}

export function makeProcessCell(deps: ProcessCellDeps): CellProcessor {
  return async (cell, signal, input): Promise<CellRecord> => {
    const ledger = newLedger();
    const course = deps.course();
    const llm = withSignal(
      scriptRepairRunner(
        deps.llm((event) => charge(ledger, event)),
        deps.modelFor,
      ),
      signal,
    );
    const prompt = input.prepare
      ? await input.prepare(llm, deps.modelFor("scriptWriter")).catch((error: unknown) => {
          throw new CellFailedError(error, costOf(ledger));
        })
      : input.prompt;
    const ports = cellPortsFor({
      course,
      cell,
      llm,
      prompt,
      ...(deps.format !== undefined && { format: deps.format }),
      modelFor: deps.modelFor,
      writerEffort: deps.writerEffort,
      injectedDraft: input.injectedDraft,
      signal,
    });
    const outcome = await repairWithMeter(deps, ports, ledger);
    const owner =
      cell.kind === "topic" ? course.topicById.get(cell.id) : course.lessonById.get(cell.id);
    const { writer, checker } = ports.pairing;
    const pairing =
      outcome.final?.madeBy === companyOf(checker)
        ? { writer: checker, checker: writer }
        : ports.pairing;
    const script = normalizeParagraphs(outcome.final?.draft.script ?? "");
    const screen = await screenScript(outcome, llm, cell, pairing.checker, script, owner, ledger);
    return cellRecord(deps, ports, ledger, outcome, pairing, script, screen);
  };
}

async function screenScript(
  outcome: RepairOutcome,
  llm: ModelRunner,
  cell: Cell,
  checkerModel: string,
  script: string,
  owner: CourseTopic | CourseLesson | undefined,
  ledger: Ledger,
) {
  return outcome.status === "passed"
    ? screenGate(
        await runOutputScreen(llm, {
          label: cell.id,
          checkerModel,
          texts: [{ field: "script", text: script }],
          atoms: (owner?.atoms ?? []).map((statement, index) => ({
            id: `${cell.id}#${index + 1}`,
            statement,
          })),
        }).catch((error: unknown) => {
          throw new CellFailedError(error, costOf(ledger));
        }),
      )
    : null;
}

async function repairWithMeter(
  deps: ProcessCellDeps,
  ports: ReturnType<typeof cellPortsFor>,
  ledger: Ledger,
) {
  const driver = deps.driver?.();
  const paidGates = ports.paidGates;
  const outcome = await repairCell({
    ...ports,
    ...(deps.mayRepair && { mayRepair: deps.mayRepair }),
    ...(deps.repaired && { repaired: deps.repaired }),
    ...(deps.upstream && { upstream: deps.upstream }),
    paidGates: async (draft, check) => {
      const result = await paidGates(draft, check);
      if (driver && isStandIn(driver)) return { ...result, checkedBy: "stand-in" };
      if (driver === "gateway" && result.checkedBy === "stand-in")
        throw new Error("The gateway accuracy judge answered from an unexpected company");
      return result;
    },
  }).catch((error: unknown) => {
    throw new CellFailedError(error, costOf(ledger));
  });
  return outcome;
}

function cellRecord(
  deps: ProcessCellDeps,
  ports: ReturnType<typeof cellPortsFor>,
  ledger: Ledger,
  outcome: RepairOutcome,
  pairing: Pairing,
  script: string,
  screen: Awaited<ReturnType<typeof screenScript>>,
): CellRecord {
  const heldOut =
    outcome.status === "heldOut"
      ? { reason: outcome.reason, detail: outcome.detail }
      : screen && !screen.pass
        ? { reason: "output screen", detail: screen.detail }
        : null;
  return {
    madeBy: outcome.final?.madeBy === "owner" ? null : (outcome.final?.madeBy ?? null),
    checkedBy: outcome.checkedBy,
    checkerModel: pairing.checker,
    status: heldOut ? "heldOut" : "passed",
    heldOut,
    model: pairing.writer,
    judgeModels: [pairing.checker, deps.modelFor("scriptJudge")],
    cap: ports.cap,
    history: outcome.history,
    final: outcome.final
      ? {
          converged: heldOut === null,
          rounds: outcome.rounds,
          regens: outcome.regens,
          script,
          ...(screen?.pass
            ? { screenedScriptSha256: sha256(script), screenedVerbatim: true as const }
            : {}),
          raw: outcome.final.raw,
          wordCount: outcome.final.draft.wordCount,
          gates: screen ? [...outcome.gates, screen] : outcome.gates,
          madeBy: outcome.final.madeBy,
          checkedBy: outcome.checkedBy,
        }
      : null,
    escalation: heldOut ? `held out (${heldOut.reason}): ${heldOut.detail}` : null,
    cost: costOf(ledger),
  };
}
