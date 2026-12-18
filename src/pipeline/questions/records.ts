import { z } from "zod";
import { toolFor } from "../atoms/records.ts";

const text = z.string().trim().min(1);

const choiceWrite = z.object({
  item: text,
  stem: text,
  correct: text,
  wrong: z.array(z.object({ text, source: text, whyWrong: text })).max(3),
  explanation: text,
});

const writtenWrite = z.object({ item: text, stem: text, modelAnswer: text, explanation: text });

const numberWrite = z.object({
  item: text,
  stem: text,
  formula: text,
  unit: z.string().trim(),
  tolerance: z.number().min(0),
  variants: z.array(z.record(z.string(), z.number())).min(1).max(4),
  explanation: text,
});

export const writerRecord = z.object({
  choice: z.array(choiceWrite),
  written: z.array(writtenWrite),
  number: z.array(numberWrite),
});

export type WriterRecord = z.infer<typeof writerRecord>;
export const writerTool = toolFor(
  "questions",
  "The questions written for the planned items",
  writerRecord,
);

const BASES = ["atoms", "wording", "own_knowledge", "guess"] as const;

export const solverRecord = z.object({
  option: z.string().trim(),
  number: z.number().nullable(),
  answer: z.string(),
  basis: z.enum(BASES),
  optionChecks: z.array(z.object({ option: text, falseFromAtoms: z.boolean(), reason: text })),
  outsideInstruction: z.boolean(),
  note: z.string(),
});

export const choiceReview = solverRecord.extend({ counterexample: text.nullable() });
export type SolverRecord = z.infer<typeof solverRecord> & { counterexample?: string | null };
export const choiceReviewTool = toolFor(
  "solve",
  "Solve the question and test whether multiple answers can apply to the same case",
  choiceReview,
);
export const solverTool = toolFor(
  "solve",
  "Your answer to the question, and why each other option is wrong",
  solverRecord,
);

const MARKS = ["present", "missing", "wrong"] as const;

export const graderRecord = z.object({
  marks: z.array(z.object({ atom: text, mark: z.enum(MARKS), quote: z.string(), feedback: text })),
});

export type GraderRecord = z.infer<typeof graderRecord>;
export const graderTool = toolFor(
  "grade_answer",
  "Which rubric atoms the answer has, lacks or gets wrong",
  graderRecord,
);

export const sealedRecord = z.object({
  items: z.array(
    z.object({
      text,
      answer: text,
      kind: z.enum(["assessment", "task", "learner", "written"]),
      source: z.string(),
      objective: text,
      inScope: z.boolean(),
      needsPicture: z.boolean(),
    }),
  ),
});

export type SealedRecord = z.infer<typeof sealedRecord>;
export const sealedTool = toolFor("sealed", "The sealed test items for the course", sealedRecord);
