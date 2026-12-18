import { lessonIdOfCell, lessonOf, topicOf } from "../course/cells.ts";
import {
  type Allocation,
  bannedLabelsOf,
  type ExampleHome,
  reservedSiblingCases,
} from "../course/family-map.ts";
import { norm } from "../course/term-variants.ts";
import { slugOf } from "../course/topic-id.ts";
import type { Cell, Course, CourseExample, CourseLesson, CourseTopic } from "../course/types.ts";
import { type TeachingPlan, teachingPlanFor } from "./assessment/teaching-plan.ts";
import type { TeachingSource } from "./assessment/teaching-sources.ts";
import type { ScriptDesign } from "./design-schema.ts";

interface Objective {
  id: string;
  statement: string;
}

interface InstructionStep {
  paragraph: number;
  move: string;
  objectiveIds: string[];
  statements: string[];
  misconception?: string;
}

export interface Reasoning {
  opening?: "integrated";
  goal: string;
  success: string | null;
  steps: {
    source: string;
    objective: string;
    startingPoint: string | null;
    needs: { objective: string; reason: string }[];
  }[];
}

export interface InstructionPlan {
  reasoning?: Reasoning;
  modeling?: "declarative";
  applicationIds?: string[];
  design?: ScriptDesign;
  previousExamples?: readonly ExampleHome[];
  term: string;
  objectives: Objective[];
  curriculumExcerpt: string | null;
  steps: InstructionStep[];
  example: CourseExample | null;
  prior: string[];
  screenedPrior?: boolean;
  related: string[];
  guidance: string[];
}

export function allocationFor(topicId: string, plan?: InstructionPlan): Allocation | undefined {
  const demonstration = plan?.design?.demonstration;
  if (!demonstration) return undefined;
  const { label, why } = plan?.example ?? demonstration;
  const previous = plan?.previousExamples;
  return { topicId, label, why, ...(previous?.length && { previous }) };
}

function licensedExample(
  course: Course,
  lessonId: string,
  topic: CourseTopic | null,
  sources: readonly TeachingSource[],
) {
  const example = topic?.example;
  if (!topic || !example || !sources.some((s) => s.role === "example")) return null;
  const excluded = [
    ...bannedLabelsOf(course, lessonId),
    ...reservedSiblingCases(course, lessonId, slugOf(topic.id)),
  ];
  const label = ` ${norm(example.label)} `;
  return excluded.some((name) => label.includes(` ${norm(name)} `)) ? null : { ...example };
}

function keyOf(text: string) {
  return text.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

function curriculum(lesson: CourseLesson) {
  const rejected = new Set(
    [
      lesson.introMisconception,
      ...lesson.topics.map((t) => (t.closing.mode === "misrule" ? t.closing.mistakenBelief : null)),
    ].flatMap((text) => (text ? [keyOf(text)] : [])),
  );
  const objectives = new Map<string, Objective>();
  const objective = (id: string, statement: string) => {
    const key = keyOf(statement);
    if (!key || rejected.has(key)) return null;
    const old = objectives.get(key);
    if (old) return old;
    const value = { id, statement };
    objectives.set(key, value);
    return value;
  };

  return { objectives, objective };
}

function instructionMove(move: string, topic: CourseTopic | null, example: CourseExample | null) {
  if (move === "retrieve") return topic ? "model" : "explain";
  if (move === "reconstruct") return "define";
  if (move === "workExample" && !example) return "model";
  return move;
}

function coverage(
  cell: Cell,
  lesson: CourseLesson,
  topic: CourseTopic | null,
  plan: TeachingPlan,
  example: CourseExample | null,
) {
  const { objectives, objective } = curriculum(lesson);
  const anchor = topic?.definition ?? lesson.statement;
  const first = objective(plan.steps[0]?.sources[0]?.id ?? `${cell.id}#statement`, anchor);
  if (!first) throw new Error(`instructionPlan: missing supported definition for ${cell.id}`);
  const steps = plan.steps.map((step): InstructionStep => {
    const misconception = step.sources.find((s) => s.role === "misconception")?.statement;
    const facts = step.sources.flatMap((source) => {
      if (
        source.role === "misconception" ||
        (!example && (source.role === "example" || source.role === "why"))
      )
        return [];
      const fact = objective(source.id, source.statement);
      return fact ? [fact] : [];
    });
    if (!facts.length || misconception) facts.push(first);
    const move = instructionMove(step.move, topic, example);
    return {
      paragraph: step.paragraph,
      move,
      objectiveIds: [...new Set(facts.map((o) => o.id))],
      statements: [...new Set(facts.map((o) => o.statement))],
      ...(misconception ? { misconception } : {}),
    };
  });
  const opening = steps[0];
  if (!opening) throw new Error(`instructionPlan: no teaching steps for ${cell.id}`);
  for (const [i, text] of (topic ?? lesson).atoms.entries()) {
    const fact = objective(`${cell.id}#${i + 1}`, text);
    if (!fact || steps.some((step) => step.objectiveIds.includes(fact.id))) continue;
    opening.objectiveIds.push(fact.id);
    opening.statements.push(fact.statement);
  }

  return { steps, objectives: [...objectives.values()] };
}

export function instructionPlan(course: Course, cell: Cell): InstructionPlan {
  const lessonId = lessonIdOfCell(course, cell);
  const lesson = lessonOf(course, lessonId);
  const topic = cell.kind === "topic" ? topicOf(course, cell.id) : null;
  const plan = teachingPlanFor(course, cell);
  const example = licensedExample(
    course,
    lessonId,
    topic,
    plan.steps.flatMap((step) => step.sources),
  );
  const { steps, objectives } = coverage(cell, lesson, topic, plan, example);
  const before = topic
    ? course.order.findIndex((row) => row.conceptId === topic.id)
    : course.order.findLastIndex((row) => row.lessonId === lessonId) + 1;
  const prior = course.order
    .slice(0, before)
    .filter((row) => !lessonOf(course, row.lessonId).review)
    .slice(-5)
    .map((row) => row.term);
  const related = plan.prior.map((p) => p.term);
  if (topic?.closing.mode === "contrast")
    related.push(topicOf(course, topic.closing.compareWith).term);
  return {
    term: topic?.term ?? lesson.title,
    objectives,
    curriculumExcerpt: lesson.curriculumExcerpt ?? null,
    steps,
    example,
    prior,
    related: [...new Set(related)],
    guidance: [
      "Explain each objective directly. Never ask the learner for an answer, pose a question or give a quiz.",
      "Cover every objective before adding depth. Give the central idea the fullest explanation. Preserve every qualification and condition.",
      "Use the supplied statements as evidence. Correct a misconception immediately and label the mistaken belief explicitly.",
      !topic
        ? "Summarize the taught concepts and their differences without adding examples."
        : example
          ? "Explain why the assigned example fits. Use it once."
          : "Demonstrate the idea using an unnamed case fully supported by the supplied facts. Add no names, numbers or claims.",
    ],
  };
}
