import { allCells, lessonOfTopic, termOf } from "../../../src/pipeline/course/cells.ts";
import type { ExampleHome } from "../../../src/pipeline/course/family-map.ts";
import type { Cell, Course } from "../../../src/pipeline/course/types.ts";
import type { ScriptDesign } from "../../../src/pipeline/prompts/design-schema.ts";
import { instructionPlan } from "../../../src/pipeline/prompts/instruction-plan.ts";
import { wrapUntrusted } from "../../../src/pipeline/prompts/untrusted.ts";
import type { PromptPair } from "../../../src/pipeline/run/types.ts";

export function earlierExamples(
  course: Course,
  cell: Cell,
  approved: ReadonlyMap<string, string>,
  designs?: ReadonlyMap<string, ScriptDesign>,
): ExampleHome[] {
  if (cell.kind !== "topic" || !designs) return [];
  const { topics } = lessonOfTopic(course, cell.id);
  const earlier: ExampleHome[] = [];
  for (const topic of topics) {
    if (topic.id === cell.id) break;
    if (topic.example || !approved.has(topic.id)) continue;
    const demo = designs.get(topic.id)?.demonstration;
    if (demo) earlier.push({ topicId: topic.id, label: demo.label, why: demo.why });
  }
  return earlier;
}

export function earlierScripts(course: Course, cell: Cell, approved: ReadonlyMap<string, string>) {
  if (!approved.size) return [];
  const cells = allCells(course);
  const index = cells.findIndex((item) => item.id === cell.id);
  const earlier = cells.slice(0, index).flatMap((item) => {
    const script = approved.get(item.id);
    return script ? [{ id: item.id, term: termOf(course, item), script }] : [];
  });
  const related = new Set(instructionPlan(course, cell).related);
  const term = termOf(course, cell).toLowerCase();
  const matches = earlier
    .slice(0, -5)
    .filter((prior) => related.has(prior.term) || prior.script.toLowerCase().includes(term));
  return [...matches.slice(-3), ...earlier.slice(-5)];
}

export function withHistory(prompt: PromptPair, context: ReturnType<typeof earlierScripts>) {
  if (!context.length) return prompt;
  const history = wrapUntrusted("lesson-text", JSON.stringify(context));
  return {
    ...prompt,
    user: [
      prompt.user,
      "EARLIER SCREENED SCRIPTS (avoid repetition, never cite as factual support)",
      history,
    ].join("\n\n"),
  };
}
