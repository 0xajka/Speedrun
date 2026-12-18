import { z } from "zod";
import { ATOM_KINDS, TOPIC_TYPES } from "../../../contracts/course/kinds.ts";
import { notationRecord } from "../../../contracts/course/notation.ts";
import type { ToolSchema } from "../model/types.ts";

const text = z.string().trim().min(1);
const labels = z.array(text);

export const goalTopicsRecord = z.object({
  topics: z.array(
    z.object({ name: text, learnerCan: text, type: z.enum(TOPIC_TYPES), inScope: z.boolean() }),
  ),
});

export const sourceTopicsRecord = z.object({
  topics: z.array(
    z.object({
      name: text,
      learnerCan: text,
      type: z.enum(TOPIC_TYPES),
      evidence: labels,
      inScope: z.boolean(),
    }),
  ),
});

export const extractedAtomsRecord = z.object({
  atoms: z.array(
    z.object({
      statement: text,
      kind: z.enum(ATOM_KINDS),
      quote: text,
      passage: text,
      notation: notationRecord.optional(),
    }),
  ),
  requests: z.array(z.object({ need: text })),
});

export const recopiedQuotesRecord = z.object({
  quotes: z.array(z.object({ atom: text, quote: text })),
});

const JUDGE_VERDICTS = ["keep", "fix", "drop", "disputed"] as const;

export const judgeRecord = z.object({
  verdicts: z.array(
    z.object({
      atom: text,
      verdict: z.enum(JUDGE_VERDICTS),
      reason: text,
      fixedStatement: z.string().optional(),
      conflictPassage: z.string().optional(),
      conflictQuote: z.string().optional(),
    }),
  ),
});

export const IMAGE_KINDS_FOR_KIT = ["real", "drawn", "generated", "none"] as const;
export const SAY_AS_FORMS = ["ipa", "soundsLike", "spell", "word"] as const;

export const kitRecord = z.object({
  beats: z.array(z.object({ beat: text, atoms: labels })),
  otherNames: z.array(text),
  imageKind: z.enum(IMAGE_KINDS_FOR_KIT),
  sayAs: z.array(z.object({ text, say: text, form: z.enum(SAY_AS_FORMS) })),
});

export const coverageRecord = z.object({
  objectives: z.array(z.object({ objective: text, topics: labels })),
  questions: z.array(
    z.object({
      question: text,
      inScope: z.boolean(),
      answerable: z.boolean(),
      atoms: labels,
      answer: z.string(),
      missing: z.string(),
    }),
  ),
});

export type SourceTopics = z.infer<typeof sourceTopicsRecord>;
export type JudgeRecord = z.infer<typeof judgeRecord>;
export type KitRecord = z.infer<typeof kitRecord>;
export type CoverageRecord = z.infer<typeof coverageRecord>;

const INPUT_SCHEMA = "input_schema";

export function toolFor(name: string, description: string, record: z.ZodType): ToolSchema {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(record);
  return { name, description, [INPUT_SCHEMA]: schema };
}

export const consolidatedTopicsRecord = z.object({
  merges: z.array(z.object({ topics: labels, name: text, reason: text })),
  drops: z.array(z.object({ topic: text, reason: text })),
  renames: z.array(z.object({ topic: text, name: text })),
});

export type ConsolidatedTopics = z.infer<typeof consolidatedTopicsRecord>;
