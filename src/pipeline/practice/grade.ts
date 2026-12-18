import { askAgent, BadRecordError, ModelDeclinedError } from "../atoms/ask.ts";
import type { Metered } from "../atoms/deps.ts";
import { PromptBlock, prompt } from "../atoms/prompt.ts";
import { GRADER_REFERENCE_MODEL } from "../models.ts";
import { type GraderRecord, graderRecord, graderTool } from "../questions/records.ts";
import type { Grade } from "./mastery.ts";

export const MAX_ANSWER_CHARS = 8000;
const GRADER_MAX_TOKENS = 3000;
const QUICK_RETRIES = 1;

interface RubricAtom {
  readonly id: string;
  readonly statement: string;
}

type Mark = "present" | "missing" | "wrong";

interface AtomMark {
  readonly atomId: string;
  readonly mark: Mark;
  readonly quote: string;
  readonly feedback: string;
}

export type FreeResponseGrade =
  | {
      readonly status: "graded";
      readonly marks: readonly AtomMark[];
      readonly correct: boolean;
      readonly truncated: boolean;
      readonly gradedBy: string;
    }
  | {
      readonly status: "deferred";
      readonly retryable?: false;
      readonly modelAnswer: string;
      readonly rubric: readonly RubricAtom[];
    };

export interface GradeInput {
  readonly question: string;
  readonly rubric: readonly RubricAtom[];
  readonly answer: string;
  readonly modelAnswer: string;
}

const squash = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();

const rubricLabel = (index: number) => `a${index + 1}`;

function rubricBlock(rubric: readonly RubricAtom[]) {
  return PromptBlock.join(
    rubric.map(
      (atom, index) => prompt`${PromptBlock.reference(rubricLabel(index))}: ${atom.statement}`,
    ),
    "\n",
  );
}

function everyOnce(record: GraderRecord, rubric: readonly RubricAtom[]): string | null {
  const wanted = rubric.map((_, index) => rubricLabel(index));
  const given = record.marks.map((mark) => mark.atom);
  const ok =
    given.length === wanted.length &&
    wanted.every((label) => given.filter((item) => item === label).length === 1);
  return ok ? null : "every rubric atom must be marked exactly once";
}

function missingMarks(rubric: readonly RubricAtom[]): AtomMark[] {
  return rubric.map((atom) => ({
    atomId: atom.id,
    mark: "missing",
    quote: "",
    feedback: `Not in your answer yet: ${atom.statement}`,
  }));
}

function checkedMarks(
  record: GraderRecord,
  rubric: readonly RubricAtom[],
  answer: string,
): AtomMark[] {
  const words = squash(answer);
  return rubric.map((atom, index) => {
    const given = record.marks.find((mark) => mark.atom === rubricLabel(index));
    const quote = given?.quote.trim() ?? "";
    if (given?.mark === "missing") {
      return { atomId: atom.id, mark: "missing", quote: "", feedback: given.feedback };
    }
    if (given === undefined || quote === "" || !words.includes(squash(quote))) {
      return {
        atomId: atom.id,
        mark: "missing",
        quote: "",
        feedback: `Not in your answer yet: ${atom.statement}`,
      };
    }
    return { atomId: atom.id, mark: given.mark, quote, feedback: given.feedback };
  });
}

async function gradeWith(model: string, input: GradeInput, answer: string, meter: Metered) {
  const asked = await askAgent(meter, {
    agent: "freeResponseGrader",
    promptFolder: "practice",
    prompt: "free-response-grader-v1.md",
    model,
    values: {
      question: prompt`${input.question}`,
      rubric: rubricBlock(input.rubric),
      answer: PromptBlock.learnerAnswer(answer),
    },
    tool: graderTool,
    record: graderRecord,
    label: "free-response grader",
    maxTokens: GRADER_MAX_TOKENS,
    liveOnly: true,
    validate: (record) => everyOnce(record, input.rubric),
  });
  return { marks: checkedMarks(asked.value, input.rubric, answer), gradedBy: asked.model };
}

const answeredFully = (marks: readonly AtomMark[]) =>
  marks.length > 0 && marks.every((mark) => mark.mark === "present");

export async function gradeFreeResponse(
  input: GradeInput,
  meter: Metered,
  reference: string = GRADER_REFERENCE_MODEL,
): Promise<FreeResponseGrade> {
  const trimmed = input.answer.trim();
  if (trimmed === "") {
    return {
      status: "graded",
      marks: missingMarks(input.rubric),
      correct: false,
      truncated: false,
      gradedBy: "code",
    };
  }
  const answer = trimmed.slice(0, MAX_ANSWER_CHARS);
  const primary = meter.modelFor("freeResponseGrader");
  let temporaryFailure = false;
  for (const model of new Set([primary, reference])) {
    const retries = model === primary ? QUICK_RETRIES : 0;
    for (let attempt = 0; attempt <= retries; ++attempt) {
      try {
        const graded = await gradeWith(model, input, answer, meter);
        return {
          status: "graded",
          marks: graded.marks,
          correct: answeredFully(graded.marks),
          truncated: trimmed.length > MAX_ANSWER_CHARS,
          gradedBy: graded.gradedBy,
        };
      } catch (error) {
        if (error instanceof ModelDeclinedError || error instanceof BadRecordError) break;
        temporaryFailure = true;
      }
    }
  }
  return {
    status: "deferred",
    modelAnswer: input.modelAnswer,
    rubric: input.rubric,
    ...(!temporaryFailure && { retryable: false as const }),
  };
}

export function asGrade(grade: FreeResponseGrade): Grade {
  if (grade.status === "deferred") {
    return { shown: "model", lines: [], message: grade.modelAnswer };
  }
  return {
    shown: "mark",
    lines: grade.marks.map((mark) => ({
      atomId: mark.atomId,
      met: mark.mark === "present",
      mark: mark.mark,
      feedback: mark.feedback,
    })),
    message: null,
  };
}
