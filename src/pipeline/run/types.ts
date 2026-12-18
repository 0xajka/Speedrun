import type { CostEvent } from "../cost/cost-event.ts";
import type { Cell, CellKind, Course } from "../course/types.ts";
import type { GateResult } from "../gates/types.ts";
import type { Writer } from "../judges/company.ts";
import type { CheckedBy, Company } from "../model/stand-ins/checker.ts";
import type { ModelRunner } from "../model/types.ts";
import type { InstructionPlan } from "../prompts/instruction-plan.ts";
import type { HistoryRow } from "../repair/types.ts";

export interface PromptPair {
  directInstruction?: boolean;
  instructionPlan?: InstructionPlan;
  system: string;
  user: string;
}

export type PromptBuilder = (course: Course, cell: Cell) => PromptPair;
export type PreparePrompt = (llm: ModelRunner, model: string) => Promise<PromptPair>;

export interface CostLedger {
  usd: number;
  inputTokens: number;
  outputTokens: number;
  calls: number;
  unpricedCalls: number;
}

export type { HistoryRow } from "../repair/types.ts";

export interface CellFinal {
  madeBy?: Writer;
  checkedBy?: CheckedBy | null;
  converged: boolean;
  rounds: number;
  regens: number;
  script: string;
  screenedScriptSha256?: string;
  screenedVerbatim?: true;
  raw: string;
  wordCount: number;
  gates: GateResult[];
}

export interface CellRecord {
  status?: "passed" | "heldOut";
  heldOut?: { reason: string; detail: string } | null;
  model: string;
  judgeModels: string[];
  madeBy: Company | null;
  checkedBy: CheckedBy | null;
  checkerModel: string | null;
  cap: number;
  history: HistoryRow[];
  final: CellFinal | null;
  escalation: string | null;
  cost: CostLedger;
}

interface CellInput {
  prompt: PromptPair;
  prepare?: PreparePrompt;
  injectedDraft: string | null;
}

export type CellProcessor = (
  cell: Cell,
  signal: AbortSignal,
  input: CellInput,
) => Promise<CellRecord>;

export type IsAdvisoryGate = (gate: string, kind: CellKind) => boolean;

export interface CellMeta {
  id: string;
  kind: CellKind;
  lessonId: string;
  unit: number;
  term: string;
  position: number;
}

export interface StoredCell extends CellMeta, CellRecord {
  inputsHash: string;
  promptSha256: string;
  prompt: PromptPair;
  startedAt: string;
  finishedAt: string;
  ms: number;
  error: string | null;
  injectedDraft?: string;
}

export interface RunOptions {
  coursePath: string;
  outDir: string;
  only: string[];
  concurrency: number;
  live: boolean;
  force: boolean;
  skipEscalated: boolean;
  rerunStale: boolean;
  estimateUsd: number | null;
  finalsOnly: boolean;
  injectDrafts: ReadonlyMap<string, string>;
}

export interface SpendMeter {
  readonly atCeiling: boolean;
  begin(estimateUsd: number | null, spentMicroUsd: number): void;
  readonly usd: number;
  readonly unpricedCalls: number;
  readonly events: readonly CostEvent[];
  record(event: CostEvent): void;
  onChange(listener: (usd: number, event: CostEvent) => void): () => void;
}

export interface RunFinishSummary {
  readonly cellsRun: number;
  readonly runUsd: number;
  readonly stoppedEarly: string | null;
}

export interface CellStore {
  readCell(cell: Cell): Promise<StoredCell | null> | StoredCell | null;
  writeCell(record: StoredCell): Promise<void> | void;
  writeFinals?(finals: unknown): Promise<void> | void;
  writeRunMeta?(meta: Record<string, unknown>): Promise<void> | void;
  finishRun?(summary: RunFinishSummary): Promise<void> | void;
}

export interface RunDeps {
  execution?: "SESSION" | "REPLAY" | "LIVE";
  loadCourse: (path: string) => Course | Promise<Course>;
  listCells: (course: Course) => Cell[];
  buildPrompt: PromptBuilder;
  contextualPrompt?: (
    course: Course,
    cell: Cell,
    approved: ReadonlyMap<string, string>,
  ) => PromptPair | PreparePrompt;
  processCell: CellProcessor;
  isSuggestion: IsAdvisoryGate;
  spend: SpendMeter;
  log: (line: string) => void;
  preflight?: () => Promise<void>;
  cellStore?: CellStore;
}

export const emptyLedger = (): CostLedger => ({
  usd: 0,
  inputTokens: 0,
  outputTokens: 0,
  calls: 0,
  unpricedCalls: 0,
});
