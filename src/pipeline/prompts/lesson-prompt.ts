import type { ScriptFormat } from "../config.ts";
import { lessonOf, lessonRowsOf, topicOf, unitOfLesson } from "../course/cells.ts";
import { spokenMemberName } from "../course/intro-names.ts";
import { labelAlternatives } from "../course/term-variants.ts";
import { groupByOverviewRole } from "../course/tiers.ts";
import type { Course, OrderRow } from "../course/types.ts";
import { readingProfile } from "../reading/profile.ts";
import { briefBlock } from "./brief-block.ts";
import { lessonDirectives } from "./lesson-directives.ts";
import { fillTemplate, readMessagePair, WRITER_FORMATS } from "./prompt-file.ts";
import { hierarchySection } from "./taxonomy.ts";
import { topicLine } from "./title.ts";

const JSON_INDENT = 2;
const NO_DEFINITION = "Only the literal meaning of the label is available.";

function memberEntry(course: Course, member: OrderRow): string {
  const topic = topicOf(course, member.conceptId);
  const alternates = [
    ...new Set([...labelAlternatives(member.term).slice(1), ...(topic.alternateNames ?? [])]),
  ];
  const alsoCalled =
    alternates.length > 0 ? `\n  Alternative names: ${alternates.join(", ")} (optional, once)` : "";
  return `- ${spokenMemberName(member.term)}\n  Approved meaning: ${topic.definition || NO_DEFINITION}${alsoCalled}`;
}

export function lessonSystemPrompt(course: Course, format: ScriptFormat = "course"): string {
  return fillTemplate(
    readMessagePair(WRITER_FORMATS[format].lesson).system,
    { gradeLimit: String(readingProfile(course.file.audience).introFkMax) },
    "lesson system",
  );
}

export function buildLessonPrompt(
  course: Course,
  lessonId: string,
  format: ScriptFormat = "course",
): string {
  const writer = WRITER_FORMATS[format];
  const lesson = lessonOf(course, lessonId);
  const lessonRows = lessonRowsOf(course, lessonId);
  const { members, below } = groupByOverviewRole(lessonRows);
  const lessonJson = JSON.stringify(
    {
      course: course.file.courseName,
      unit: unitOfLesson(course, lessonId),
      title: topicLine(lesson.title),
      lesson: { id: lesson.id, description: lesson.statement },
      member_count: members.length,
      members: members.map((member) => spokenMemberName(member.term)),
      never_named: below.map((row) => spokenMemberName(row.term)),
    },
    null,
    JSON_INDENT,
  );
  return fillTemplate(
    readMessagePair(writer.lesson).inputPattern,
    {
      ...(format === "course" && { courseBrief: briefBlock(course.file) }),
      lessonRecord: writer.atoms(lessonJson),
      lessonSkills: writer.atoms(members.map((member) => memberEntry(course, member)).join("\n")),
      hierarchy: writer.atoms(hierarchySection(lessonRows)),
      deliveryConstraints: lessonDirectives(course, lessonId, members.length, format, writer.field),
    },
    `lesson ${lessonId}`,
  );
}
