import { z } from "zod";
import { toolFor } from "../atoms/records.ts";

const text = z.string().trim().min(1);
const labels = z.array(text);

export const splitRecord = z.object({
  parts: z.array(z.object({ name: text, learnerCan: text, atoms: labels })),
});

export const softLinksRecord = z.object({
  links: z.array(z.object({ topic: text, needs: text, reason: text })),
});

export const loopRecord = z.object({
  action: z.enum(["merge", "bridge"]),
  name: text,
  learnerCan: text,
  reason: text,
});

export const packRecord = z.object({
  units: z.array(
    z.object({
      title: text,
      lessons: z.array(z.object({ title: text, bigIdea: text, topics: labels })),
    }),
  ),
});

const COHERENCE_PROBLEMS = ["two-ideas", "jump", "no-story", "size"] as const;

export const coherenceRecord = z.object({
  problems: z.array(
    z.object({ lesson: z.number().int().min(1), kind: z.enum(COHERENCE_PROBLEMS), detail: text }),
  ),
});

export type PackRecord = z.infer<typeof packRecord>;
export type CoherenceRecord = z.infer<typeof coherenceRecord>;

export const TOOLS = {
  split: toolFor("split_topic", "The parts an oversized topic splits into", splitRecord),
  links: toolFor("soft_links", "Prerequisite links the term check cannot see", softLinksRecord),
  loop: toolFor("break_loop", "How to break a loop between two topics", loopRecord),
  pack: toolFor("course_outline", "Units and lessons over the ordered topics", packRecord),
  coherence: toolFor(
    "coherence_review",
    "Problems a first-time learner would meet",
    coherenceRecord,
  ),
};
