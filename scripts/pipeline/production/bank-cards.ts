import { z } from "zod";
import { codeTaskKey } from "../../../contracts/course/question-forms.ts";
import type { QuestionDraft } from "../../../src/pipeline/questions/types.ts";

export function mediaLink(from: number, to: number, src = "lesson.mp4") {
  return `${src}#t=${from.toFixed(3)},${to.toFixed(3)}`;
}

const text = z.string().min(1);
const prompt = z.object({ id: text, question: text });
const stimulus = z
  .object({
    part: z.int().positive(),
    src: z
      .string()
      .regex(/^clip-\d{2,4}\.mp4$/u)
      .optional(),
    from: z.number().nonnegative(),
    to: z.number().positive(),
  })
  .refine(({ from, to }) => to > from)
  .transform((span) => ({ ...span, media: mediaLink(span.from, span.to, span.src) }));

export const quizQuestion = z.discriminatedUnion("type", [
  prompt.extend({ type: z.literal("retrieval"), stimulus: stimulus.optional() }),
  prompt.extend({ type: z.enum(["transfer", "written"]) }),
  prompt.extend({
    type: z.literal("choice"),
    options: z
      .array(z.object({ id: text, text }))
      .min(2)
      .max(4),
  }),
  prompt.extend({ type: z.literal("number"), unit: z.string() }),
  prompt.extend({
    type: z.literal("code"),
    language: codeTaskKey.shape.language,
    starter: codeTaskKey.shape.starter.strip(),
  }),
]);

export function cardFront(item: z.infer<typeof quizQuestion>): string {
  const stem = item.question;
  if (item.type === "choice")
    return [stem, ...item.options.map((o) => `${o.id}. ${o.text}`)].join(" ");
  if (item.type === "code") return `${stem} (${item.language}) ${JSON.stringify(item.starter)}`;
  if (item.type === "number" && item.unit) return `${stem} [${item.unit}]`;
  if (item.type === "retrieval" && item.stimulus) return `${stem} ${item.stimulus.media}`;
  return stem;
}

export function bankCard(draft: QuestionDraft) {
  const prompt = { question: draft.stem };
  const feedback = draft.explanation;
  switch (draft.type) {
    case "choice": {
      const option = draft.options.find((o) => o.id === draft.key);
      if (!option) throw new Error(`bankCard: missing choice key for ${draft.plan.id}`);
      return {
        prompt: { ...prompt, options: draft.options.map(({ id, text }) => ({ id, text })) },
        feedback,
        type: draft.type,
        answer: `${option.id}. ${option.text}`,
        key: draft.key,
        options: draft.options,
      };
    }
    case "written":
      return {
        prompt,
        feedback,
        type: draft.type,
        answer: draft.modelAnswer,
        rubric: draft.rubric,
      };
    case "number": {
      const { unit, variants } = draft.numberKey;
      const first = variants[0];
      if (!first) throw new Error(`bankCard: missing numeric key for ${draft.plan.id}`);
      return {
        prompt: { ...prompt, unit },
        feedback,
        type: draft.type,
        answer: `${first.key} ${unit}`.trim(),
        numberKey: draft.numberKey,
      };
    }
    case "code": {
      const { language, starter, solution, checks, timeLimitMs } = draft.codeKey;
      return {
        prompt: { ...prompt, language, starter },
        feedback,
        type: draft.type,
        answer: JSON.stringify(solution),
        language,
        solution,
        checks,
        timeLimitMs,
      };
    }
  }
}
