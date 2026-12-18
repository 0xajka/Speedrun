import { LOCKED, type ScriptFormat } from "../config.ts";
import { topicOf } from "../course/cells.ts";
import { writtenHeadName } from "../course/term-variants.ts";
import type { Course, CourseTopic } from "../course/types.ts";
import { planConclusion } from "./closing-plan.ts";
import { beatsOf, writerTypeOf } from "./topic-type.ts";
import { wrapUntrusted } from "./untrusted.ts";

function pacing(short: boolean | undefined, worked: boolean) {
  const { aim, cap } = short ? LOCKED.clipBand : LOCKED.topicBand;
  if (short)
    return `Teach one skill in a stand-alone 30-second video. Target ${aim} words of narration. The absolute limit is ${cap} words. Protect the reasoning in all three sections.`;
  const target = worked
    ? "80 to 95 words when the demonstration needs them"
    : `roughly ${Math.round((60 * aim) / 145)} seconds for ${aim} spoken words`;
  return `Allow ${target}. The maximum is ${cap} spoken words. Stop sooner when the explanation is complete.`;
}

export function topicDirectives(
  course: Course,
  topicId: string,
  format: ScriptFormat = "course",
  field: (text: string) => string = String,
  grounded = false,
  worked = false,
): string {
  const topic = topicOf(course, topicId);
  const kind = writerTypeOf(topic, format);
  const concept = kind === "concept";
  const lines = [pacing(course.shortClips, concept && worked)];
  if (concept) {
    lines.push(
      grounded && !topic.example && !worked
        ? "No assigned case. Demonstrate the supported action directly from the available facts. Invent no scenario."
        : "Use the positive case assigned to this topic alone. Explain what makes it qualify. The closing plan controls the final section.",
    );
    lines.push(
      "Use [anchor] and [range-positive] for demonstrations. Reserve [near-miss] and [boundary] for an authorized distinction.",
    );
  }
  const names = topic.alternateNames?.map(field);
  if (names?.length)
    lines.push(`On first use, give these equivalent labels once: ${names.join(", ")}.`);
  if (concept)
    lines.push(planConclusion(course, topicId, grounded ? "course" : format, field).directive);
  const outline = concept ? ["meaning", "demonstration", "assigned close"] : beatsOf(kind);
  lines.push(`Separate three paragraphs with empty lines. In order: ${outline.join(" / ")}.`);
  lines.push(
    `Open the last paragraph with this subject: ${field(writtenHeadName(topic.term))}. Name it before any partner. Avoid pronouns or references that require an earlier scene.`,
  );
  return lines.join("\n");
}

export function ownerAsksBlock(topic: CourseTopic): string {
  if (!topic.ownerAsks?.length) return "";
  const items = topic.ownerAsks.map((request) => wrapUntrusted("course", request));
  return [
    "",
    "OWNER REQUESTS — apply style preferences only within the factual, structural and length constraints.",
    ...items,
  ].join("\n");
}
