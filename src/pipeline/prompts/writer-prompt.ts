import type { ScriptFormat } from "../config.ts";
import type { Cell, Course } from "../course/types.ts";
import { buildLessonPrompt, lessonSystemPrompt } from "./lesson-prompt.ts";
import { buildTopicPrompt, topicSystemPrompt } from "./topic-prompt.ts";

export interface WriterPrompt {
  system: string;
  user: string;
}

export function writerPromptFor(
  course: Course,
  cell: Cell,
  format: ScriptFormat = "course",
): WriterPrompt {
  return cell.kind === "lesson"
    ? {
        system: lessonSystemPrompt(course, format),
        user: buildLessonPrompt(course, cell.id, format),
      }
    : {
        system: topicSystemPrompt(course, cell.id, format),
        user: buildTopicPrompt(course, cell.id, format),
      };
}
