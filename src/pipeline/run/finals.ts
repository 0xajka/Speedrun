import { normalizeNFC } from "@raoh/notation-199x";
import type { Cell, CellKind, Course } from "../course/types.ts";
import { classifyWebAddresses, type ScreenState, screenStateOf } from "../gates/output-screen.ts";
import type { GateResult } from "../gates/types.ts";
import { type CheckedBy, type Company, hasCheckerProvenance } from "../model/stand-ins/checker.ts";
import { stripInvisible } from "../prompts/untrusted.ts";
import { cellFileName } from "./cells.ts";
import { sha256 } from "./inputs-hash.ts";
import type { HistoryRow, IsAdvisoryGate, StoredCell } from "./types.ts";

const PAID_JUDGES: ReadonlySet<string> = new Set([
  "accuracy",
  "exampleFit",
  "elements",
  "workingMemory",
]);

interface FinalVerdict {
  pass: boolean;
  blocking: boolean;
  detail: string;
  evidence: string[];
}

export interface FinalsCell {
  TEST_injectedDraft?: string;
  id: string;
  kind: CellKind;
  lessonId: string;
  unit: number;
  term: string;
  script: string | null;
  words: number;
  gates: Record<string, FinalVerdict>;
  judges: Record<string, FinalVerdict>;
  converged: boolean;
  screen: ScreenState;
  screenedScriptSha256: string | null;
  screenedVerbatim?: true;
  madeBy: Company | null;
  checkedBy: CheckedBy | null;
  checkerModel: string | null;
  rounds: number;
  regens: number;
  escalation: string | null;
  costUsd: number;
  failedIn: Record<string, string[]>;
  notes: string[];
  seconds: number;
  model: string;
  cap: number;
  cellFile: string;
}

interface FinalsTotals {
  cells: number;
  done: number;
  converged: number;
  escalated: number;
  errored: number;
  missing: number;
  words: number;
  costUsd: number;
  unpricedCalls: number;
  inputTokens: number;
  outputTokens: number;
  cellSeconds: number;
  avgCostUsdPerCell: number;
  avgSecondsPerCell: number;
  [extra: string]: unknown;
}

export interface Finals {
  course: { name: string; code: string; file: string };
  cells: FinalsCell[];
  totals: FinalsTotals;
}

const round = (value: number, places: number): number => Number(value.toFixed(places));

export function scriptNotes(script: string): string[] {
  const notes: string[] = [];
  if (script.includes(";")) {
    notes.push(
      "semicolon in the script (the writer prompt bans semicolons; no harness gate checks it)",
    );
  }
  if (/[—–]/.test(script)) {
    notes.push("em or en dash in the script (no harness rule covers it)");
  }
  return notes;
}

function stageLabel(row: HistoryRow): string {
  if (row.stage === "draft") return "draft";
  if (row.stage === "regen-draft") return `regen${row.regen}`;
  if (row.stage === "final") return "final";
  return `r${row.round}`;
}

export function failedIn(history: readonly HistoryRow[]): Record<string, string[]> {
  const fired: Record<string, string[]> = {};
  for (const row of history) {
    if (row.stage === "final") continue;
    for (const result of row.gates) {
      if (result.pass) continue;
      const labels = fired[result.gate];
      if (labels) labels.push(stageLabel(row));
      else fired[result.gate] = [stageLabel(row)];
    }
  }
  return fired;
}

function splitVerdicts(
  gates: readonly GateResult[],
  kind: CellKind,
  isAdvisory: IsAdvisoryGate,
): Pick<FinalsCell, "gates" | "judges"> {
  const out: Pick<FinalsCell, "gates" | "judges"> = { gates: {}, judges: {} };
  for (const result of gates) {
    const target = PAID_JUDGES.has(result.gate) ? out.judges : out.gates;
    target[result.gate] = {
      pass: result.pass,
      blocking: !isAdvisory(result.gate, kind),
      detail: result.detail,
      evidence: result.evidence ?? [],
    };
  }
  return out;
}

export function hasScreenedScript(
  script: string,
  proof: { screenedScriptSha256?: string | null; screenedVerbatim?: true },
  evidence: readonly string[],
): boolean {
  if (proof.screenedScriptSha256 !== sha256(script) || stripInvisible(script) !== script)
    return false;
  if (!proof.screenedVerbatim && (/<[!/?a-z]/i.test(script) || normalizeNFC(script) !== script))
    return false;
  const { addresses, ambiguous } = classifyWebAddresses(script);
  const reviewed = new Set(evidence);
  return addresses.length === 0 && ambiguous.every((address) => reviewed.has(address));
}

export function storedScreen(record: StoredCell): ScreenState {
  const final = record.final;
  const state = screenStateOf(final?.gates ?? []);
  if (state !== "passed") return state;
  if (
    !final ||
    !hasCheckerProvenance(record) ||
    !hasScreenedScript(
      final.script,
      final,
      final.gates.findLast((gate) => gate.gate === "outputScreen")?.evidence ?? [],
    )
  )
    return "unscreened";
  return "passed";
}

function scriptStatus(record: StoredCell) {
  const screen = storedScreen(record);
  return { converged: Boolean(record.final?.converged) && screen === "passed", screen };
}

export function screenedAndConverged(record: StoredCell): boolean {
  return scriptStatus(record).converged;
}

export function finalsCell(record: StoredCell, isAdvisory: IsAdvisoryGate): FinalsCell {
  const final = record.final;
  return {
    ...(record.injectedDraft ? { TEST_injectedDraft: record.injectedDraft } : {}),
    id: record.id,
    kind: record.kind,
    lessonId: record.lessonId,
    unit: record.unit,
    term: record.term,
    script: final?.script ?? null,
    words: final?.wordCount ?? 0,
    ...splitVerdicts(final?.gates ?? [], record.kind, (gate, kind) =>
      gate === "exampleFit" && record.prompt.instructionPlan?.design
        ? false
        : isAdvisory(gate, kind),
    ),
    ...scriptStatus(record),
    screenedScriptSha256: final?.screenedScriptSha256 ?? null,
    ...(final?.screenedVerbatim ? { screenedVerbatim: true } : {}),
    madeBy: record.madeBy ?? null,
    checkedBy: record.checkedBy ?? null,
    checkerModel: record.checkerModel ?? null,
    rounds: final?.rounds ?? 0,
    regens: final?.regens ?? 0,
    escalation: record.escalation,
    costUsd: round(record.cost.usd, 4),
    failedIn: failedIn(record.history),
    notes: scriptNotes(final?.script ?? ""),
    seconds: Math.round(record.ms / 100) / 10,
    model: record.model,
    cap: record.cap,
    cellFile: `cells/${cellFileName(record)}`,
  };
}

export function buildFinals(
  course: Course,
  cells: readonly Cell[],
  readStored: (cell: Cell) => StoredCell | null,
  isAdvisory: IsAdvisoryGate,
  extra: Record<string, unknown> = {},
): Finals {
  const out: FinalsCell[] = [];
  let converged = 0;
  let escalated = 0;
  let errored = 0;
  let missing = 0;
  let costUsd = 0;
  let unpricedCalls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let ms = 0;
  let words = 0;
  for (const cell of cells) {
    const record = readStored(cell);
    if (!record) {
      missing += 1;
      continue;
    }
    const result = finalsCell(record, isAdvisory);
    if (record.error) errored += 1;
    else if (result.converged) converged += 1;
    else escalated += 1;
    costUsd += record.cost.usd;
    unpricedCalls += record.cost.unpricedCalls;
    inputTokens += record.cost.inputTokens;
    outputTokens += record.cost.outputTokens;
    ms += record.ms;
    words += result.words;
    out.push(result);
  }
  const done = out.length;
  return {
    course: { name: course.file.courseName, code: course.file.courseCode, file: course.path },
    cells: out,
    totals: {
      cells: cells.length,
      done,
      converged,
      escalated,
      errored,
      missing,
      words,
      costUsd: round(costUsd, 4),
      unpricedCalls,
      inputTokens,
      outputTokens,
      cellSeconds: Math.round(ms / 1000),
      avgCostUsdPerCell: done ? round(costUsd / done, 4) : 0,
      avgSecondsPerCell: done ? Math.round(ms / done / 100) / 10 : 0,
      ...extra,
    },
  };
}
