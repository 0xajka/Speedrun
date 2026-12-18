import type { ScriptFormat } from "../config.ts";
import type { CellKind } from "../course/types.ts";
import type { SCRIPT_JUDGE_POLICY, ScriptJudgeGate } from "../gates/advisory.ts";
import type { Draft, GateResult } from "../gates/types.ts";
import type { Checker, Writer } from "../judges/company.ts";
import type { PaidGates } from "../judges/paid-judges.ts";

export interface Take {
  raw: string;
  draft: Draft;
  madeBy: Writer;
}

export interface Pairing {
  writer: string;
  checker: string;
}

interface HistoryMeta {
  kind: CellKind;
  lessonItemId: string;
  term: string;
  model: string;
  band: { aim: number; cap: number } | null;
  introVersion?: string;
}

export interface CellPorts {
  format?: ScriptFormat;
  meta: HistoryMeta;
  cap: number;
  pairing: Pairing;
  initial?: Take;
  generate(dossier: string | null, writerModel: string): Promise<Take>;
  edit(take: Take, fixes: string[]): Promise<Take>;
  deterministicGates(draft: Draft): GateResult[];
  coverage?(draft: Draft): Promise<GateResult>;
  paidGates: PaidGates;
  isBlocking(result: GateResult): boolean;
  directiveFor(result: GateResult): string;
  exampleOverride?: string;
  statements?: readonly string[];
  retype?(failing: readonly GateResult[]): Promise<{ type: string; take: Take } | null>;
  upstream?: Upstream;
  checkBudget?(): void;
  mayRepair?(): Promise<boolean>;
  repaired?(): Promise<void>;
}

export type SendBackStage = NonNullable<(typeof SCRIPT_JUDGE_POLICY)[ScriptJudgeGate]>;
export const UPSTREAM_KINDS = ["split", "ordering"] as const;
export type UpstreamKind = (typeof UPSTREAM_KINDS)[number];
export const isUpstreamKind = (kind: string): kind is UpstreamKind =>
  UPSTREAM_KINDS.some((known) => known === kind);

export interface Upstream {
  readonly tried: ReadonlySet<UpstreamKind>;
}

export interface Diagnosis {
  gate: Exclude<ScriptJudgeGate, "exampleFit">;
  sendTo: SendBackStage;
}

export interface Route {
  readonly gate: Diagnosis["gate"];
  readonly kind: Diagnosis["sendTo"];
  readonly detail: string;
  readonly parts?: readonly (readonly string[])[];
  readonly retypedTo?: string;
  readonly handBack?: true;
  readonly repeated?: true;
}

interface JudgedRow {
  allPass: boolean;
  gates: GateResult[];
  script: string;
  wordCount: number;
  madeBy: Writer;
  checkedBy: Checker | null;
  paidSkipped?: true;
}

interface DraftRow extends JudgedRow {
  stage: "draft";
  round: 0;
  regen: 0;
  raw: string;
}

interface EditRow extends JudgedRow, HistoryMeta {
  stage: "edit";
  round: number;
  regen: number;
  fixes: string[];
}

interface RegenRow extends JudgedRow, HistoryMeta {
  stage: "regen-draft";
  round: number;
  regen: number;
  rewriteLesson: true;
}

interface SendBackRow extends JudgedRow, HistoryMeta {
  stage: "send-back";
  round: number;
  regen: number;
  diagnosis: Diagnosis[];
  routes: Route[];
}

interface OtherWriterRow extends JudgedRow, HistoryMeta {
  stage: "other-writer";
  round: number;
  regen: number;
  writerModel: string;
  checkerModel: string;
  refused: string | null;
}

interface FinalRow extends JudgedRow, HistoryMeta {
  stage: "final";
  final: true;
  converged: boolean;
  rounds: number;
  regens: number;
  heldOut: string | null;
}

export type HistoryRow = DraftRow | EditRow | RegenRow | SendBackRow | OtherWriterRow | FinalRow;

export type HistoryStage = HistoryRow["stage"];

interface Outcome {
  final: Take;
  rounds: number;
  regens: number;
  gates: GateResult[];
  history: HistoryRow[];
  routes: Route[];
}

export interface Passed extends Outcome {
  status: "passed";
  checkedBy: Checker;
}

const HELD_OUT_REASONS = [
  "failed every check",
  "run ceiling",
  "the model declined",
  "invalid model reply",
  "could not be checked",
  "sent back",
] as const;

export type HeldOutReason = (typeof HELD_OUT_REASONS)[number];

export interface HeldOut extends Omit<Outcome, "final"> {
  final: Take | null;
  status: "heldOut";
  reason: HeldOutReason;
  detail: string;
  checkedBy: Checker | null;
}

export type RepairOutcome = Passed | HeldOut;
