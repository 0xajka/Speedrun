import type { CourseTopic } from "../course/types.ts";

const NO_KIT = "No supplemental teaching materials. Use only the supplied meaning and evidence.";
const NO_FACTS = "  (no supporting facts: keep it to one short sentence, or skip it)";

function flatFacts(topic: CourseTopic): string[] {
  const statements = (topic.kit?.beats ?? []).flatMap((beat) => beat.statements);
  return [
    "Supporting facts to assign across the three sections:",
    ...statements.map((statement) => `  - ${statement}`),
  ];
}

function beatLines(topic: CourseTopic, beats: readonly string[]): string[] {
  const named = (topic.kit?.beats ?? []).map((beat) => beat.beat);
  if (named.length !== beats.length || named.some((name, index) => name !== beats[index])) {
    return flatFacts(topic);
  }
  return (topic.kit?.beats ?? []).flatMap((beat, index) => [
    `Beat ${index + 1}, paragraph ${index + 1}: ${beat.beat}`,
    ...(beat.statements.length > 0
      ? beat.statements.map((statement) => `  - ${statement}`)
      : [NO_FACTS]),
  ]);
}

function sayLines(topic: CourseTopic): string[] {
  const entries = topic.kit?.sayAs ?? [];
  if (entries.length === 0) return [];
  return [
    "Say it like this (the voice handles these; write the name the ordinary way):",
    ...entries.map((entry) => `  - ${entry.text}: ${entry.say}`),
  ];
}

function exhibitLines(topic: CourseTopic): string[] {
  const exhibits = topic.kit?.exhibits ?? [];
  if (exhibits.length === 0) return [];
  return [
    "Board exhibits (drawn by code, never retyped by you):",
    ...exhibits.map((exhibit) => `  - ${exhibit.id}, ${exhibit.kind}: ${exhibit.notation}`),
  ];
}

export function kitBlock(topic: CourseTopic, beats: readonly string[]): string {
  const kit = topic.kit;
  if (!kit) return NO_KIT;
  return [
    ...beatLines(topic, beats),
    ...(kit.otherNames.length > 0 ? [`Other names: ${kit.otherNames.join(", ")}`] : []),
    ...sayLines(topic),
    ...exhibitLines(topic),
  ].join("\n");
}
