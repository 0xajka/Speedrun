import type { ScriptFormat } from "../config.ts";
import { lessonOf, lessonRowsOf, rowOf, topicOf } from "../course/cells.ts";
import { type Allocation, familyAssignments, renderFamilyMap } from "../course/family-map.ts";
import { sourceContentFor } from "../course/source-content.ts";
import { firstSplitDepth, tierOf } from "../course/tiers.ts";
import { lessonIdOf, slugOf } from "../course/topic-id.ts";
import type { Cell, Course } from "../course/types.ts";
import type { JudgeContext, JudgeModels } from "../judges/context.ts";
import { comparisonVocabulary } from "../judges/wm-exception.ts";
import { suppliedLimit } from "../prompts/assessment/limit.ts";
import { planConclusion } from "../prompts/closing-plan.ts";
import { beatsOf, writerTypeOf } from "../prompts/topic-type.ts";

type JudgeFacts = Pick<JudgeContext, "concept" | "cell">;

function topicFacts(
  course: Course,
  topicId: string,
  format: ScriptFormat,
  allocation?: Allocation,
): JudgeFacts {
  const topic = topicOf(course, topicId);
  const lessonId = lessonIdOf(topicId);
  const plan = planConclusion(course, topicId, allocation ? "course" : format);
  const scope = allocation && plan.mode === "bound" && suppliedLimit(topic) === null;
  const alternateNames = topic.alternateNames ?? [];
  const topicType = writerTypeOf(topic, format);
  return {
    concept: {
      term: topic.term,
      definition: topic.definition,
      ...(alternateNames.length > 0 ? { alternateNames } : {}),
    },
    cell: {
      kind: "topic",
      ownSlug: slugOf(topicId),
      comparisonTerms: comparisonVocabulary(
        familyAssignments(course, lessonId, allocation),
        topic.term,
        slugOf(topicId),
      ),
      tier: tierOf(rowOf(course, topicId), lessonRowsOf(course, lessonId)).tier,
      familyMap: renderFamilyMap(course, lessonId, !!allocation, allocation),
      topicType,
      beats: beatsOf(topicType),
      plan: {
        directive: plan.directive,
        mode: scope ? "scope" : plan.mode,
        partnerTerm: plan.partnerTerm,
        mistakenBelief: plan.mistakenBelief,
      },
    },
  };
}

function lessonFacts(course: Course, lessonId: string): JudgeFacts {
  const lesson = lessonOf(course, lessonId);
  return {
    concept: { term: lesson.statement, definition: "" },
    cell: {
      kind: "lesson",
      lessonId,
      memberTerms: firstSplitDepth(lessonRowsOf(course, lessonId)),
      errorToCorrect: lesson.introMisconception?.trim() || null,
    },
  };
}

export function judgeContextFor(
  course: Course,
  cell: Cell,
  models: JudgeModels,
  format: ScriptFormat = "course",
  allocation?: Allocation,
): JudgeContext {
  const facts =
    cell.kind === "topic"
      ? topicFacts(course, cell.id, format, allocation)
      : lessonFacts(course, cell.id);
  return {
    format,
    models,
    sourceContent: sourceContentFor(course, cell),
    workedExample: null,
    ...facts,
  };
}
