import { TOPIC_TYPES } from "../../../contracts/course/kinds.ts";
import { BEATS } from "../atoms/mapping/beats.ts";
import type { ScriptFormat } from "../config.ts";
import type { CourseTopic } from "../course/types.ts";

export type WriterType = (typeof TOPIC_TYPES)[number];

const isWriterType = (value: string | undefined): value is WriterType =>
  TOPIC_TYPES.some((type) => type === value);

export function writerTypeOf(topic: CourseTopic, format: ScriptFormat = "course"): WriterType {
  return format === "course" && isWriterType(topic.type) ? topic.type : "concept";
}

export function promptFileFor(type: WriterType): string {
  return `topic-types/${type.replaceAll("_", "-")}.md`;
}

export function beatsOf(type: WriterType): readonly string[] {
  return BEATS[type];
}
