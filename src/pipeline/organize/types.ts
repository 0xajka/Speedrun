import type { ATOM_KINDS } from "../../../contracts/course/kinds.ts";
import type { AtomBrief } from "../atoms/library.ts";
import type { TopicType } from "../atoms/topics.ts";

export const NO_COURSE_PLAN = "the course plan could not be created";

export type AtomKind = (typeof ATOM_KINDS)[number];

export interface OrganizeAtom {
  readonly id: string;
  readonly statement: string;
  readonly kind: AtomKind;
  readonly notation: boolean;
  readonly boardSeconds?: number;
}

export interface OrganizeTopic {
  readonly id: string;
  readonly name: string;
  readonly learnerCan: string;
  readonly type: TopicType;
  readonly otherNames: readonly string[];
  readonly sourceRank: number;
  readonly outlineRank?: number;
  readonly atoms: readonly OrganizeAtom[];
}

export interface AtomPrerequisite {
  readonly atom: string;
  readonly needs: string;
  readonly reason: string;
}

export interface OrganizeInput {
  readonly brief: AtomBrief;
  readonly topics: readonly OrganizeTopic[];
  readonly prerequisites?: readonly AtomPrerequisite[];
}

type Made = "kept" | "split" | "merged" | "bridge" | "trimmed";

export interface PlacedTopic extends OrganizeTopic {
  readonly made: Made;
  readonly from: readonly string[];
}

export interface Need {
  readonly topic: string;
  readonly needs: string;
  readonly hard: boolean;
  readonly reason: string;
  readonly terms: readonly string[];
}

interface OrganizedLesson {
  readonly title: string;
  readonly bigIdea: string;
  readonly topics: readonly string[];
}

export interface OrganizedUnit {
  readonly title: string;
  readonly lessons: readonly OrganizedLesson[];
}

export interface OrganizedCourse {
  readonly topics: readonly PlacedTopic[];
  readonly needs: readonly Need[];
  readonly order: readonly string[];
  readonly units: readonly OrganizedUnit[];
  readonly log: readonly string[];
}

export const kept = (topic: OrganizeTopic): PlacedTopic => ({
  ...topic,
  made: "kept",
  from: [topic.id],
});

const outlineSlot = (topic: Pick<OrganizeTopic, "outlineRank">) =>
  topic.outlineRank ?? Number.MAX_SAFE_INTEGER;

export const earliestOutline = (
  a: Pick<OrganizeTopic, "outlineRank">,
  b: Pick<OrganizeTopic, "outlineRank">,
): { readonly outlineRank?: number } => {
  const slot = Math.min(outlineSlot(a), outlineSlot(b));
  return slot === Number.MAX_SAFE_INTEGER ? {} : { outlineRank: slot };
};

export const readingOrder = (a: OrganizeTopic, b: OrganizeTopic) =>
  outlineSlot(a) - outlineSlot(b) ||
  a.sourceRank - b.sourceRank ||
  (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
