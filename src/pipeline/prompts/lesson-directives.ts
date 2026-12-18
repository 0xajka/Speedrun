import type { ScriptFormat } from "../config.ts";
import { introMisconceptionOf, lessonOf } from "../course/cells.ts";
import { overviewPacing } from "../course/intro-budget.ts";
import type { Course } from "../course/types.ts";

export function lessonDirectives(
  course: Course,
  lessonId: string,
  memberCount: number,
  format: ScriptFormat = "course",
  field: (raw: string) => string = String,
): string {
  const budget = overviewPacing(memberCount, course.shortClips);
  const instructions = [
    `Aim for ${budget.aim} spoken words. Stop sooner if the idea is clear. Hard limit: ${budget.cap} words.`,
    `Cover all ${memberCount} listed entries. Give each a single sentence explaining its meaning in plain language.`,
    "Use no examples or specific names beyond the roster. Leave the examples array empty.",
  ];
  if (course.shortClips)
    instructions.push("Record a separate 30-second overview. Say each distinction once.");
  if (format === "short-video") instructions.push("Make no assumptions about viewing order.");
  else {
    instructions.push(
      "The learner just encountered these ideas. Avoid promises about what comes next.",
    );
    if (lessonOf(course, lessonId).review) {
      instructions.push(
        "This roster consists of lessons. State the focus of each, distinguish them and introduce no new content.",
      );
    }
  }
  const wrong = introMisconceptionOf(course, lessonId);
  if (wrong)
    instructions.push(
      "After the synthesis include a separate correction. Name its subject, state the likely error as a belief and correct it within two sentences.",
      `Assigned error: ${field(wrong.replace(/\.\s*$/, ""))}`,
    );
  return instructions.join("\n");
}
