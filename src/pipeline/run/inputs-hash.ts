import { hash } from "node:crypto";
import type { Cell, Course } from "../course/types.ts";
import { withStableBoundaries } from "../prompts/untrusted.ts";
import type { PromptPair } from "./types.ts";

export function sha256(input: string): string {
  return hash("sha256", input, "hex");
}

const pairDigest = (first: string, second: string) => sha256([first, second].join("\n\0\n"));

export function promptSha256({ system, user }: PromptPair): string {
  return pairDigest(system, withStableBoundaries(user));
}

function recordFor(course: Course, { kind, id }: Cell) {
  if (kind === "lesson") return { lesson: course.lessonById.get(id) ?? null };
  const topic = course.topicById.get(id) ?? null;
  const container = course.lessonOfTopic.get(id);
  if (!container) return { topic, lesson: null };
  const { id: lessonId, statement, atoms, bannedLabels = [] } = container;
  return { topic, lesson: { id: lessonId, statement, atoms, bannedLabels } };
}

export function inputsHash(course: Course, cell: Cell, prompt: PromptPair) {
  const record = recordFor(course, cell);
  return pairDigest(promptSha256(prompt), JSON.stringify(record));
}
