import type { TOPIC_TYPES } from "../../../contracts/course/kinds.ts";

export type TopicType = (typeof TOPIC_TYPES)[number];

export type TopicFrom = "goal" | "sources" | "both";

export interface TopicDraft {
  readonly name: string;
  readonly learnerCan: string;
  readonly type: TopicType;
  readonly from: TopicFrom;
  readonly evidence: readonly string[];
  readonly otherNames: readonly string[];
  readonly embedding: readonly number[];
}

export interface Dropped {
  readonly name: string;
  readonly reason: string;
}
