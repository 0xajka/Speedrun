import { scriptTokens } from "../../audio/take-check.ts";
import type { CourseFile, CourseLesson, CourseTopic, CourseUnit } from "../../course/types.ts";
import { hasCheckerProvenance, type Provenance } from "../../model/stand-ins/checker.ts";
import { type FinalsCell, hasScreenedScript } from "../finals.ts";
import { sha256 } from "../inputs-hash.ts";
import { recapTerm, topicSlug } from "./course-file.ts";
import type { ScriptCell, ScriptKind } from "./script-cell.ts";
import { normalizeParagraphs } from "./script-text.ts";

interface OrderedScript {
  cell: ScriptCell;
  text: string;
}

export interface PlayOrder {
  scripts: OrderedScript[];
  missing: string[];
  heldOut: string[];
  overridden: string[];
  screenErrors: string[];
}

type FinalsLookup = (id: string) => FinalsCell | undefined;
type OverrideLookup = (id: string) => string | null;

export const overrideFileName = (id: string): string => `${id.replaceAll("::", "__")}.txt`;

export function failedChecks(cell: FinalsCell): string[] {
  const gates = Object.entries(cell.gates)
    .filter(([, verdict]) => verdict.blocking !== false && !verdict.pass)
    .map(([name]) => name);
  const judges = Object.entries(cell.judges)
    .filter(([, verdict]) => !verdict.pass)
    .map(([name]) => name);
  return [...gates, ...judges];
}

interface Slot {
  id: string;
  kind: ScriptKind;
  unit: CourseUnit;
  lesson: CourseLesson;
  term: string;
  slug: string;
  topic: CourseTopic | null;
}

function slots(course: CourseFile): Slot[] {
  const out: Slot[] = [];
  for (const unit of course.units) {
    for (const lesson of unit.lessons) {
      for (const topic of lesson.topics) {
        out.push({
          id: topic.id,
          kind: "topic",
          unit,
          lesson,
          term: topic.term,
          slug: topicSlug(topic.id),
          topic,
        });
      }
      if (lesson.topics.length > 1) {
        const slug = `${lesson.id.toLowerCase()}-recap`;
        out.push({
          id: lesson.id,
          kind: "recap",
          unit,
          lesson,
          term: recapTerm(lesson.title),
          slug,
          topic: null,
        });
      }
    }
  }
  return out;
}

export type ScreenOverride = (
  final: FinalsCell,
  text: string,
  atoms: readonly string[],
) => Promise<Provenance | null>;

type Final = NonNullable<ReturnType<FinalsLookup>>;

function screenedFinal(final: Final): boolean {
  const original = normalizeParagraphs(final.script ?? "");
  return (
    final.screen === "passed" &&
    final.gates.outputScreen?.pass === true &&
    hasCheckerProvenance(final) &&
    hasScreenedScript(original, final, final.gates.outputScreen.evidence)
  );
}

async function overrideProof(
  slot: Slot,
  final: Final,
  text: string,
  screenOverride: ScreenOverride | undefined,
  screenErrors: string[],
): Promise<Provenance | null> {
  let proof: Provenance | null = null;
  try {
    proof =
      text && screenOverride
        ? await screenOverride(final, text, (slot.topic ?? slot.lesson).atoms ?? [])
        : null;
  } catch (error) {
    screenErrors.push(`${slot.id}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (
    !proof ||
    proof.madeBy !== final.madeBy ||
    !hasCheckerProvenance({ model: final.model, ...proof })
  )
    return null;
  return proof;
}

function playedCell(
  slot: Slot,
  final: Final,
  text: string,
  n: number,
  changed: boolean,
  proof: Provenance | null,
) {
  return {
    n,
    stem: `${n.toString().padStart(3, "0")}-${slot.slug}`,
    id: slot.id,
    kind: slot.kind,
    unit: slot.unit.unit,
    unitTitle: slot.unit.title,
    lesson: slot.lesson.id,
    lessonTitle: slot.lesson.title,
    lessonStatement: slot.lesson.statement,
    term: slot.term,
    words: scriptTokens(text).length,
    converged: !changed && final.converged,
    madeBy: final.madeBy,
    checkedBy: proof?.checkedBy ?? final.checkedBy,
    checkerModel: proof?.checkerModel ?? final.checkerModel,
    screenedScriptSha256: sha256(text),
    rounds: changed ? 0 : final.rounds,
    failed: changed ? [] : failedChecks(final),
    escalation: changed ? null : final.escalation,
    gates: changed ? 1 : Object.keys(final.gates).length,
    judges: changed ? 0 : Object.keys(final.judges).length,
    definition: slot.topic?.definition ?? null,
  };
}

export async function playOrder(
  course: CourseFile,
  finals: FinalsLookup,
  override: OverrideLookup = () => null,
  screenOverride?: ScreenOverride,
): Promise<PlayOrder> {
  const result: PlayOrder = {
    scripts: [],
    missing: [],
    heldOut: [],
    overridden: [],
    screenErrors: [],
  };
  for (const slot of slots(course)) {
    const final = finals(slot.id);
    if (!final?.script?.trim()) {
      result.missing.push(slot.id);
      continue;
    }
    if (!screenedFinal(final)) {
      result.heldOut.push(slot.id);
      continue;
    }
    const replaced = override(slot.id);
    const text = normalizeParagraphs(replaced ?? final.script);
    const changed = text !== normalizeParagraphs(final.script);
    const proof = changed
      ? await overrideProof(slot, final, text, screenOverride, result.screenErrors)
      : null;
    if (changed && !proof) {
      result.heldOut.push(slot.id);
      continue;
    }
    if (replaced !== null) result.overridden.push(slot.id);
    const n = result.scripts.length + 1;
    result.scripts.push({ text, cell: playedCell(slot, final, text, n, changed, proof) });
  }
  return result;
}
