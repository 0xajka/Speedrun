import type { ScriptFormat } from "../config.ts";

type TopicTier = "category" | "leaf" | "singleton";

export interface ConclusionPlan {
  directive: string;
  mode: string;
  partnerTerm: string | null;
  mistakenBelief: string | null;
}

export interface ConceptFacts {
  term: string;
  definition: string;
  teachingMove?: string;
  alternateNames?: string[];
}

export interface TopicJudgeCell {
  kind: "topic";
  ownSlug: string;
  tier: TopicTier;
  familyMap: string;
  comparisonTerms?: readonly string[];
  plan: ConclusionPlan | null;
  topicType: string;
  beats: readonly string[];
}

export interface LessonJudgeCell {
  kind: "lesson";
  lessonId: string;
  memberTerms: string[];
  errorToCorrect: string | null;
}

export type JudgeCell = TopicJudgeCell | LessonJudgeCell;

export interface JudgeModels {
  others: string;
}

export interface JudgeContext {
  format?: ScriptFormat;
  models: JudgeModels;
  sourceContent: string | null;
  workedExample: string | null;
  concept: ConceptFacts;
  cell: JudgeCell;
}
