import { topicBudget } from "../../config.ts";
import { lessonOf, lessonRowsOf, rowOf, topicOf } from "../../course/cells.ts";
import { overviewPacing, type WordBudget } from "../../course/intro-budget.ts";
import { spokenMemberName } from "../../course/intro-names.ts";
import { groupByOverviewRole } from "../../course/tiers.ts";
import type { Cell, Course, CourseTopic } from "../../course/types.ts";
import { paragraphsOf } from "../../gates/text.ts";
import { type WriterType, writerTypeOf } from "../topic-type.ts";
import { sourceOf, type TeachingSource, topicSources } from "./teaching-sources.ts";

const PERSON_OR_WORK = "person_or_work";

const MOVES = {
  concept: ["define", "workExample", "contrast"],
  procedure: ["selectMethod", "workSteps", "diagnose"],
  principle: ["stateRule", "interpret", "limit"],
  process: ["start", "trace", "outcome"],
  event: ["situate", "explainCause", "consequence"],
  [PERSON_OR_WORK]: ["identify", "attribute", "impact"],
} as const satisfies Record<WriterType, readonly [string, string, string]>;

type Move =
  | (typeof MOVES)[WriterType][number]
  | "correct"
  | "apply"
  | "retrieve"
  | "reconstruct"
  | "compare"
  | "synthesize";

interface TeachingStep {
  readonly paragraph: number;
  readonly move: Move;
  readonly sources: readonly TeachingSource[];
}

interface PriorIdea {
  readonly topicId: string;
  readonly term: string;
  readonly intervening: number;
  readonly unit: "topic" | "lesson";
}

interface Target<Paragraph extends number> {
  readonly paragraph: Paragraph;
  readonly sourceIds: readonly string[];
}

type LearningCheck = { readonly feedback: Target<3> } & (
  | {
      readonly kind: "justify" | "complete" | "explain" | "recall";
      readonly cue: { readonly paragraph: 2; readonly position: "penultimate" };
      readonly answer: Target<2>;
    }
  | {
      readonly kind: "distinguish" | "predict" | "applyLimit";
      readonly cue: { readonly paragraph: 2; readonly position: "last" };
      readonly answer: Target<3>;
    }
  | {
      readonly kind: "compare" | "recall";
      readonly cue: { readonly paragraph: 1; readonly position: "last" };
      readonly answer: Target<2>;
    }
);

export interface TeachingPlan {
  readonly cell: Cell;
  readonly type: WriterType | "recap" | "unitReview";
  readonly budget: WordBudget;
  readonly prior: readonly PriorIdea[];
  readonly steps: readonly TeachingStep[];
  readonly checks: readonly [LearningCheck];
}

const idsOf = (sources: readonly TeachingSource[]) => sources.map((source) => source.id);

function earlierIdeas(
  course: Course,
  topic: CourseTopic,
  priorTopicIds: readonly string[],
): PriorIdea[] {
  const { position } = rowOf(course, topic.id);
  const earlier = course.order
    .slice(0, position - 1)
    .filter((row) => !lessonOf(course, row.lessonId).review);
  const known = new Set(priorTopicIds);
  if (topic.parentId) known.add(topic.parentId);
  if (writerTypeOf(topic) === "concept" && topic.closing.mode === "contrast") {
    known.add(topic.closing.compareWith);
  }
  if (!earlier.some((row) => known.has(row.conceptId))) {
    const facts = new Set(topic.atoms);
    if (topic.closing.mode === "misrule") facts.delete(topic.closing.mistakenBelief);
    const reused = earlier.findLast((row) => {
      const definition = topicOf(course, row.conceptId).definition;
      return definition.trim() && facts.has(definition);
    });
    if (reused) known.add(reused.conceptId);
  }
  return earlier.flatMap((row, index): PriorIdea[] =>
    known.has(row.conceptId)
      ? [
          {
            topicId: row.conceptId,
            term: spokenMemberName(row.term),
            intervening: earlier.length - index - 1,
            unit: "topic",
          },
        ]
      : [],
  );
}

type TopicSources = ReturnType<typeof topicSources>;

function delayedAnswer(
  type: WriterType,
  last: TeachingSource | undefined,
  end: TeachingSource | undefined,
) {
  if (type === "concept" && !last && end?.role === "contrast") return "distinguish";
  if (type === "process" && last && end) return "predict";
  if ((type === "principle" || !last) && end?.role === "limit") return "applyLimit";
  return null;
}

function topicCheck(type: WriterType, { intro, practice, close }: TopicSources): LearningCheck {
  const last = practice.findLast(({ role }) => role !== "clue");
  const cue = { paragraph: 2, position: "penultimate" } as const;
  const fallback = idsOf(intro.slice(0, 1));
  const feedbackIds = idsOf(close);
  if (!close.length || close[0]?.role === "misconception") feedbackIds.push(...fallback);
  const feedback: Target<3> = { paragraph: 3, sourceIds: feedbackIds };
  const delayed = delayedAnswer(type, last, close[0]);
  if (delayed) {
    return {
      kind: delayed,
      cue: { paragraph: 2, position: "last" },
      answer: feedback,
      feedback,
    };
  }
  if (!last) {
    return { kind: "recall", cue, answer: { paragraph: 2, sourceIds: fallback }, feedback };
  }
  const complete = type === "procedure" && practice.length > 1;
  return {
    kind: type === "concept" ? "justify" : complete ? "complete" : "explain",
    cue,
    answer: { paragraph: 2, sourceIds: [last.id] },
    feedback,
  };
}

function topicPlan(course: Course, cell: Cell, priorTopicIds: readonly string[]): TeachingPlan {
  const topic = topicOf(course, cell.id);
  const type = writerTypeOf(topic);
  const sources = topicSources(course, topic, type);
  const [open, model, close] = MOVES[type];
  const end = sources.close[0]?.role;
  const practice = sources.practice[0]?.role;
  const resolve = end === "misconception" ? "correct" : end === "limit" ? "limit" : close;
  return {
    cell,
    type,
    budget: { ...topicBudget(course.shortClips) },
    prior: earlierIdeas(course, topic, priorTopicIds),
    steps: [
      { paragraph: 1, move: open, sources: sources.intro },
      {
        paragraph: 2,
        move: !practice || practice === "clue" ? "retrieve" : model,
        sources: sources.practice,
      },
      { paragraph: 3, move: end ? resolve : "apply", sources: sources.close },
    ],
    checks: [topicCheck(type, sources)],
  };
}

function comparisonIds(course: Course, definitions: ReadonlyMap<string, TeachingSource>) {
  for (const [id, meaning] of definitions) {
    const beat = topicOf(course, id).closing;
    if (beat.mode !== "contrast") continue;
    const partner = definitions.get(beat.compareWith);
    if (partner) return [meaning.id, partner.id];
  }
  return idsOf([...definitions.values()].filter((_, i) => i === 0 || i === definitions.size - 1));
}

function recapPlan(course: Course, cell: Cell): TeachingPlan {
  const lesson = lessonOf(course, cell.id);
  const rows = lessonRowsOf(course, cell.id);
  const { members } = groupByOverviewRole(rows);
  const definitions = new Map(
    members.map((member) => {
      const topic = topicOf(course, member.conceptId);
      return [topic.id, sourceOf(topic, "definition", topic.definition)] as const;
    }),
  );
  const meanings = [...definitions.values()];
  const frame: TeachingSource = {
    id: `${cell.id}#statement`,
    role: "lesson",
    statement: lesson.statement,
  };
  const steps: TeachingStep[] = [
    { paragraph: 1, move: "retrieve", sources: [frame] },
    { paragraph: 2, move: "reconstruct", sources: meanings },
    { paragraph: 3, move: members.length > 1 ? "compare" : "apply", sources: meanings },
    { paragraph: 4, move: "synthesize", sources: [frame] },
  ];
  if (lesson.introMisconception?.trim()) {
    steps.push({
      paragraph: 5,
      move: "correct",
      sources: [
        {
          id: `${cell.id}#misconception`,
          role: "misconception",
          statement: lesson.introMisconception,
        },
      ],
    });
  }
  const last = rows.at(-1)?.position ?? 0;
  const sourceIds = comparisonIds(course, definitions);
  return {
    cell,
    type: lesson.review ? "unitReview" : "recap",
    budget: overviewPacing(members.length, course.shortClips),
    prior: members.map((row) => ({
      topicId: row.conceptId,
      term: spokenMemberName(row.term),
      intervening: last - row.position,
      unit: lesson.review ? "lesson" : "topic",
    })),
    steps,
    checks: [
      {
        kind: members.length > 1 ? "compare" : "recall",
        cue: { paragraph: 1, position: "last" },
        answer: { paragraph: 2, sourceIds },
        feedback: { paragraph: 3, sourceIds },
      },
    ],
  };
}

export function teachingPlanFor(
  course: Course,
  cell: Cell,
  priorTopicIds: readonly string[] = [],
): TeachingPlan {
  return cell.kind === "lesson" ? recapPlan(course, cell) : topicPlan(course, cell, priorTopicIds);
}

const sentences = new Intl.Segmenter("und", { granularity: "sentence" });

export function teachingExchangeFor(plan: TeachingPlan, script: string) {
  const [check] = plan.checks;
  const paragraphs = paragraphsOf(script);
  const phrases = [...sentences.segment(paragraphs[check.cue.paragraph - 1] ?? "")];
  const cue = phrases.at(check.cue.position === "last" ? -1 : -2)?.segment.trim();
  const answer =
    check.answer.paragraph === check.cue.paragraph
      ? phrases.at(-1)?.segment.trim()
      : paragraphs[check.answer.paragraph - 1];
  const feedback = paragraphs[check.feedback.paragraph - 1];
  if (!cue || !answer || !feedback || !/[?？؟፧⁇⁈⁉]["'…\p{Pf}\p{Pe}]*$/u.test(cue)) return null;
  return { cue, answer, feedback };
}
