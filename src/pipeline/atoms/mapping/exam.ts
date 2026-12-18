import { mapPool } from "../../run/pool.ts";
import type { AgentAnswer } from "../ask.ts";
import { checkerCompany, type Metered } from "../deps.ts";
import type { AtomBrief, SealedItem } from "../library.ts";
import type { CoverageRecord } from "../records.ts";

export const EXAM_BATCH_SIZE = 12;
type Examine = (
  brief: AtomBrief,
  sealed: readonly SealedItem[],
) => Promise<AgentAnswer<CoverageRecord>>;

export async function examineInBatches(
  brief: AtomBrief,
  sealed: readonly SealedItem[],
  meter: Metered,
  fine: boolean,
  examine: Examine,
) {
  const count = Math.max(brief.objectives.length, sealed.length);
  const width = fine ? EXAM_BATCH_SIZE : Math.max(1, count);
  const starts = Array.from({ length: Math.ceil(count / width) }, (_, i) => i * width);
  const parts = await mapPool(starts, 2, async (start) => {
    meter.signal?.throwIfAborted();
    const objectives = brief.objectives.slice(start, start + width);
    const { value, model } = await examine(
      { ...brief, objectives },
      sealed.slice(start, start + width),
    );
    return { ...value, checkedBy: checkerCompany(meter, "coverageExaminer", model) };
  });
  return {
    objectives: parts.flatMap((p) => p.objectives),
    questions: parts.flatMap((p) => p.questions),
    checkedBy: parts[0]?.checkedBy ?? null,
  };
}

function answerLinks(
  ids: ReadonlyMap<string, string>,
  sealed: readonly SealedItem[],
  record: CoverageRecord,
) {
  const byQuestion = new Map(record.questions.map((item) => [item.question, item]));
  return new Map(
    sealed.flatMap((q) => {
      const result = byQuestion.get(q.label);
      if (!result?.inScope || !result.answerable || !result.answer.trim()) return [];
      const links = new Set(result.atoms);
      const atoms = [...links].flatMap((label) => ids.get(label) ?? []);
      return atoms.length && atoms.length === links.size
        ? [[q.label, { id: q.id, atoms }] as const]
        : [];
    }),
  );
}

export function scoreAnswers(
  ids: ReadonlyMap<string, string>,
  sealed: readonly SealedItem[],
  record: CoverageRecord,
  fine: boolean,
) {
  const inScope = record.questions.filter((item) => item.inScope);
  const links = fine ? answerLinks(ids, sealed, record) : undefined;
  const gaps = inScope
    .filter((item) =>
      links
        ? !links.has(item.question)
        : !item.answerable || !item.atoms.some((atom) => ids.has(atom)),
    )
    .map((item) => ({
      kind: "question" as const,
      missing: item.missing || `No verified answer for ${item.question}`,
    }));
  return {
    gaps,
    answers: links && [...links.values()],
    counts: {
      answerable: inScope.length - gaps.length,
      inScope: inScope.length,
      outOfScope: record.questions.length - inScope.length,
    },
  };
}
