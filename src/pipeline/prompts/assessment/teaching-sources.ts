import { topicOf } from "../../course/cells.ts";
import type { Course, CourseTopic } from "../../course/types.ts";
import { beatsOf, type WriterType } from "../topic-type.ts";
import { suppliedLimit } from "./limit.ts";

export interface TeachingSource {
  readonly id: string;
  readonly role:
    | "definition"
    | "example"
    | "why"
    | "step"
    | "contrast"
    | "misconception"
    | "limit"
    | "fact"
    | "clue"
    | "lesson";
  readonly statement: string;
}

export function sourceOf(
  topic: CourseTopic,
  role: TeachingSource["role"],
  statement: string,
  slot: string = role,
): TeachingSource {
  const index = topic.atoms.indexOf(statement);
  return { id: `${topic.id}#${index < 0 ? slot : index + 1}`, role, statement };
}

function boundary(course: Course, topic: CourseTopic): TeachingSource[] {
  const beat = topic.closing;
  if (beat.mode === "contrast") {
    const partner = topicOf(course, beat.compareWith);
    return [
      sourceOf(topic, "contrast", beat.decidingProperty),
      sourceOf(partner, "definition", partner.definition),
    ];
  }
  if (beat.mode === "misrule") return [sourceOf(topic, "misconception", beat.mistakenBelief)];
  const limit = suppliedLimit(topic);
  return limit ? [sourceOf(topic, "limit", limit)] : [];
}

function usable(topic: CourseTopic, statement: string): boolean {
  const text = statement.trim();
  const beat = topic.closing;
  return text !== "" && (beat.mode !== "misrule" || text !== beat.mistakenBelief.trim());
}

export function assignedFacts(
  topic: CourseTopic,
  type: WriterType,
  index: number,
): TeachingSource[] {
  const beat = topic.kit?.beats[index];
  if (!beat || beat.beat !== beatsOf(type)[index]) return [];
  const seen = new Set([topic.definition.trim()]);
  return beat.statements.flatMap((text, n) => {
    if (!usable(topic, text) || seen.has(text.trim())) return [];
    seen.add(text.trim());
    return [sourceOf(topic, "fact", text, `kit-${index + 1}-${n + 1}`)];
  });
}

function unassignedClue(topic: CourseTopic): TeachingSource[] {
  const beat = topic.closing;
  const reserved =
    beat.mode === "contrast"
      ? beat.decidingProperty
      : beat.mode === "misrule"
        ? beat.mistakenBelief
        : beat.scopeLimit;
  const excluded = new Set(["", reserved.trim(), topic.definition.trim()]);
  const clue = topic.atoms.find((text) => !excluded.has(text.trim()));
  return clue ? [sourceOf(topic, "clue", clue)] : [];
}

function practiceSources(topic: CourseTopic, type: WriterType): TeachingSource[] {
  const example = topic.example;
  if (type === "concept" && example && usable(topic, example.why) && usable(topic, example.label)) {
    return [sourceOf(topic, "example", example.label), sourceOf(topic, "why", example.why)];
  }
  if (!topic.kit) return unassignedClue(topic);
  if (type === "procedure") {
    const worked = topic.kit.exhibits.find(
      (e) =>
        e.kind === "worked" && e.steps.length > 1 && e.steps.every((text) => usable(topic, text)),
    );
    if (worked) {
      return worked.steps.map((text, n) => sourceOf(topic, "step", text, `${worked.id}-${n + 1}`));
    }
  }
  return assignedFacts(topic, type, 1);
}

export function topicSources(course: Course, topic: CourseTopic, type: WriterType) {
  const intro = [sourceOf(topic, "definition", topic.definition), ...assignedFacts(topic, type, 0)];
  const practice = practiceSources(topic, type);
  const third = assignedFacts(topic, type, 2);
  const planned =
    type === "concept" ||
    (type === "procedure" && topic.closing.mode === "misrule") ||
    (type === "principle" && topic.closing.mode === "bound")
      ? boundary(course, topic)
      : [];
  const close =
    planned.length && type === "concept"
      ? planned
      : [...planned, ...third.filter((item) => !planned.some((source) => source.id === item.id))];
  return { intro, practice, close };
}
