import type { CourseTopic } from "../../course/types.ts";

export function suppliedLimit(topic: CourseTopic): string | null {
  const beat = topic.closing;
  if (beat.mode !== "bound") return null;
  const text = beat.scopeLimit.trim();
  return text && text !== "Stay within the supplied facts." && text !== topic.definition.trim()
    ? beat.scopeLimit
    : null;
}
