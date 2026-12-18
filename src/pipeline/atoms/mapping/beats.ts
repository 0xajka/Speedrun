import type { TOPIC_TYPES } from "../../../../contracts/course/kinds.ts";

type TopicType = (typeof TOPIC_TYPES)[number];

const PERSON_OR_WORK = "person_or_work";

export const BEATS: Readonly<Record<TopicType, readonly string[]>> = {
  concept: ["name and definition", "one example and why", "nearest contrast"],
  event: ["what happened", "why it happened", "what it changed"],
  process: ["start state", "the linked steps", "end state"],
  procedure: ["when to use it", "the steps on a worked case", "the common mistake"],
  principle: ["the rule", "what each part means", "where it stops holding"],
  [PERSON_OR_WORK]: ["who or what", "the claim it made", "why it mattered"],
};
