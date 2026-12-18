import type { ScriptFormat } from "../config.ts";
import { lessonOfTopic, lessonRowsOf, rowOf, topicOf } from "../course/cells.ts";
import { renderFamilyMap } from "../course/family-map.ts";
import { formatExcerpts } from "../course/source-extract.ts";
import { topicPack } from "../course/source-pack.ts";
import { tierOf } from "../course/tiers.ts";
import type { Course, CourseFile } from "../course/types.ts";
import { readingProfile } from "../reading/profile.ts";
import { briefBlock } from "./brief-block.ts";
import { planConclusion } from "./closing-plan.ts";
import { allocationFor, type InstructionPlan } from "./instruction-plan.ts";
import { kitBlock } from "./kit-block.ts";
import {
  fillTemplate,
  guardrailsText,
  readMessagePair,
  topicRulesText,
  WRITER_FORMATS,
} from "./prompt-file.ts";
import { roleBlock } from "./role-block.ts";
import { hierarchySection } from "./taxonomy.ts";
import { topicLine } from "./title.ts";
import { ownerAsksBlock, topicDirectives } from "./topic-directives.ts";
import { beatsOf, type WriterType, writerTypeOf } from "./topic-type.ts";
import { courseField, wrapUntrusted } from "./untrusted.ts";

const NO_EXTRACT =
  "Only the supplied definition supports this topic. Omit additional assertions, numbers or named illustrations.";
const JSON_INDENT = 2;

export function conceptTypeOf(course: Course, topicId: string): string {
  const topic = topicOf(course, topicId);
  const hasChildren = lessonOfTopic(course, topicId).topics.some(
    (other) => other.parentId === topicId,
  );
  return topic.type ?? (hasChildren ? "category" : "term");
}

export function topicConceptJson(course: Course, topicId: string): string {
  const topic = topicOf(course, topicId);
  const lesson = lessonOfTopic(course, topicId);
  return JSON.stringify(
    {
      course: course.file.courseName,
      unit: rowOf(course, topicId).unit,
      title: topicLine(lesson.title),
      lesson: { id: lesson.id, description: lesson.statement },
      concept: {
        id: topic.id,
        term: topic.term,
        definition: topic.definition,
        type: conceptTypeOf(course, topicId),
      },
    },
    null,
    JSON_INDENT,
  );
}

function systemValues(file: CourseFile): Record<string, string> {
  return { gradeLimit: String(readingProfile(file.audience).topicFkMax) };
}

function typeRole(type: WriterType): string {
  const beats = beatsOf(type).map((beat, index) => `  ${index + 1}. ${beat}`);
  return [`ROLE: ${type.replaceAll("_", " ")} topic.`, ...beats].join("\n");
}

function loadedType(course: Course, topicId: string, format: ScriptFormat) {
  const writer = WRITER_FORMATS[format];
  const type = writerTypeOf(topicOf(course, topicId), format);
  const template = readMessagePair(writer.topic(type));
  return { type, template, writer };
}

export function topicSystemPrompt(
  course: Course,
  topicId: string,
  format: ScriptFormat = "course",
  practice: "separate" | "spoken" = "separate",
): string {
  const rules = {
    ...systemValues(course.file),
    practiceMode:
      practice === "spoken"
        ? "Add only the single practice cue specified in the lesson. State its solution immediately afterward."
        : "Reserve all questions and requests for a response for the separate practice activity.",
  };
  const { template } = loadedType(course, topicId, format);
  if (format === "short-video") return fillTemplate(template.system, rules, "clip rules");
  return fillTemplate(
    template.system,
    {
      ...systemValues(course.file),
      narrationPolicy: fillTemplate(topicRulesText(), rules, "topic rules"),
    },
    `topic ${topicId} system`,
  );
}

function teachingExtract(course: Course, topicId: string, plan?: InstructionPlan) {
  const grounded = !!plan?.design;
  const pack = topicPack(course, topicId, grounded);
  return formatExcerpts(
    grounded && plan
      ? {
          ...pack,
          claims: plan.objectives.map(({ statement }) => ({ text: statement, scope: "concept" })),
          examples: plan.example ? pack.examples : [],
        }
      : pack,
  );
}

export function buildTopicPrompt(
  course: Course,
  topicId: string,
  format: ScriptFormat = "course",
  plan?: InstructionPlan,
): string {
  const lesson = lessonOfTopic(course, topicId);
  const lessonRows = lessonRowsOf(course, lesson.id);
  const topic = topicOf(course, topicId);
  const { type, template, writer } = loadedType(course, topicId, format);
  const { tier } = tierOf(rowOf(course, topicId), lessonRows);
  const grounded = !!plan?.design;
  const extract = teachingExtract(course, topicId, plan);
  const role =
    type === "concept"
      ? roleBlock(
          tier,
          planConclusion(course, topicId, grounded ? "course" : format, writer.field).role,
        )
      : typeRole(type);
  const atoms = grounded ? (text: string) => wrapUntrusted("atoms", text) : writer.atoms;
  const field = grounded ? courseField : writer.field;
  const example = plan?.design?.demonstration;
  const allocation = allocationFor(topicId, plan);
  const family =
    type === "concept" ? atoms(renderFamilyMap(course, lesson.id, grounded, allocation)) : "";
  const directives = topicDirectives(course, topicId, format, field, grounded, !!example);
  const filled = fillTemplate(
    template.inputPattern,
    {
      skillRecord: atoms(topicConceptJson(course, topicId)),
      teachingRole: role,
      hierarchy: atoms(hierarchySection(lessonRows, topicId)),
      authorizedExcerpts: extract
        ? grounded
          ? wrapUntrusted("passage", extract)
          : writer.source(extract)
        : NO_EXTRACT,
      ...(format === "short-video"
        ? { caseAssignments: family, deliveryConstraints: directives }
        : {
            courseBrief: briefBlock(course.file),
            supportingNotes: writer.atoms(kitBlock(topic, beatsOf(type))),
            relatedCases: family
              ? `\n## Case assignments for related topics\n\n${family}\n\n`
              : "\n",
            deliveryConstraints: `${directives}${ownerAsksBlock(topic)}`,
          }),
    },
    `topic ${topicId}`,
  );
  return `${filled}\n\n${guardrailsText(format)}`;
}
