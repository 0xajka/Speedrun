import { z } from "zod";
import { GOAL_KINDS } from "../../../contracts/course/kinds.ts";
import { toolFor } from "../atoms/records.ts";

const text = z.string().trim().min(1);

const DEPTHS = ["survey", "working", "exam-ready", "expert"] as const;
const FRESHNESS = ["stable", "fast-moving"] as const;
const BRIEF_SLOTS = [
  "goal",
  "audience",
  "startsFrom",
  "depth",
  "inScope",
  "outOfScope",
  "deadline",
  "role",
  "ownMaterial",
  "evidence",
] as const;

export const BRIEF_SLOT_COUNT = BRIEF_SLOTS.length;

export const classifyRecord = z.object({
  kind: z.enum(GOAL_KINDS).nullable(),
  unclear: z.boolean(),
  freshness: z.enum(FRESHNESS),
  subjects: z.array(text),
  requestLanguage: text,
  needs: z.array(text),
});

export const scoperRecord = z.object({
  goal: text,
  anchor: z.string().nullable(),
  audience: text,
  startsFrom: text,
  depth: z.enum(DEPTHS),
  inScope: z.array(text),
  outOfScope: z.array(text),
  deadline: z.string().nullable(),
  role: z.enum(["learner", "expert"]),
  evidence: text,
  missing: z.array(z.enum(BRIEF_SLOTS)),
  question: z.string().nullable(),
  choices: z.array(text),
});

const outlineUnits = z.array(
  z.object({
    title: text,
    topics: z.array(z.object({ name: text, anchor: z.string().nullable() })),
  }),
);

export const outlineRecord = z.object({ title: text, units: outlineUnits });

export const courseOutline = z
  .object({ units: outlineUnits })
  .refine(
    (outline) => outline.units.length > 0 && outline.units.every((unit) => unit.topics.length > 0),
    "an outline needs at least one unit and every unit at least one topic",
  );

export type CourseOutline = z.infer<typeof courseOutline>;

export function outlineTopicCount(outline: CourseOutline): number {
  return outline.units.reduce((total, unit) => total + unit.topics.length, 0);
}

export type Classification = z.infer<typeof classifyRecord>;
export type ScoperRecord = z.infer<typeof scoperRecord>;
export type OutlineRecord = z.infer<typeof outlineRecord>;

export const SCOPING_TOOLS = {
  classify: toolFor("classify_goal", "What kind of goal this is", classifyRecord),
  scoper: toolFor("course_brief", "The course brief as far as it can be filled", scoperRecord),
  outline: toolFor("draft_outline", "Units and topic names for the brief", outlineRecord),
};
