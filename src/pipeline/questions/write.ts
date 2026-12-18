import { askAgent } from "../atoms/ask.ts";
import { type Metered, type Writer, writerCompany } from "../atoms/deps.ts";
import { PromptBlock, prompt } from "../atoms/prompt.ts";
import { evalFormula, fillTemplate, formulaNames, roundKey } from "./formula.ts";
import {
  atomsBlock,
  itemsBlock,
  type LabelledItem,
  type Labels,
  type SourceLayout,
} from "./labels.ts";
import { type WriterRecord, writerRecord, writerTool } from "./records.ts";
import type {
  ChoiceDraft,
  ChoiceOption,
  NumberDraft,
  QuestionDraft,
  QuestionTopic,
  WrittenDraft,
} from "./types.ts";

const WRITER_MAX_TOKENS = 12000;
const MAX_VARIANT_KEY = 1e12;
const LETTERS = ["A", "B", "C", "D"] as const;

export interface QuestionBrief {
  readonly goal: string;
  readonly audience: string | null;
  readonly depth: string | null;
  readonly narration?: string;
  readonly sourceLayout?: SourceLayout;
}

export interface WriteRequest {
  readonly brief: QuestionBrief;
  readonly topic: QuestionTopic;
  readonly labels: Labels;
  readonly items: readonly LabelledItem[];
  readonly objections: ReadonlyMap<string, string>;
}

export interface Written {
  readonly drafts: readonly QuestionDraft[];
  readonly problems: ReadonlyMap<string, string>;
  readonly madeBy: Writer;
  readonly model: string;
}

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash;
}

function shuffled<T>(list: readonly T[], seed: string): T[] {
  return list
    .map((value, index) => ({ value, rank: hashOf(`${seed}:${index}`) }))
    .sort((a, b) => a.rank - b.rank)
    .map((entry) => entry.value);
}

export function briefBlock(brief: QuestionBrief) {
  const course = PromptBlock.fenced(
    "course",
    `Goal: ${brief.goal}\nAudience: ${brief.audience ?? "not set"}\nDepth: ${brief.depth ?? "not set"}`,
  );
  if (!brief.narration) return course;
  return prompt`${course}

Use the following narration only to match the learner's vocabulary and avoid repeating an example or question. Spell out unfamiliar abbreviations. Use only the checked atoms as evidence. Make each question understandable on its own and avoid clues that let a reader pick the answer without knowing the idea.
${PromptBlock.fenced("course", brief.narration)}`;
}

export function objectionsBlock(
  items: readonly LabelledItem[],
  objections: ReadonlyMap<string, string>,
) {
  const lines = items.flatMap((entry) => {
    const objection = objections.get(entry.item.id);
    return objection === undefined
      ? []
      : [prompt`${PromptBlock.reference(entry.label)}: ${objection}`];
  });
  return lines.length === 0 ? prompt`None.` : PromptBlock.join(lines, "\n");
}

function choiceOf(
  record: WriterRecord["choice"][number],
  entry: LabelledItem,
): ChoiceDraft | string {
  const allowed = new Map(entry.sources.map((source) => [source.label, source]));
  const ordering = entry.item.form === "order";
  const used = new Set<string>();
  for (const wrong of record.wrong) {
    if (ordering) continue;
    if (!allowed.has(wrong.source)) {
      return `wrong answer names ${wrong.source}, which is not a listed source`;
    }
    if (used.has(wrong.source)) return `source ${wrong.source} is used twice`;
    used.add(wrong.source);
  }
  if (record.wrong.length === 0) return "a choice question needs at least one wrong answer";
  const made: ChoiceOption[] = [
    { id: "", text: record.correct, whyWrong: null, sourceAtomId: null },
    ...record.wrong.map((wrong) => ({
      id: "",
      text: wrong.text,
      whyWrong: wrong.whyWrong,
      sourceAtomId: allowed.get(wrong.source)?.source.atom.id ?? null,
    })),
  ];
  const options = shuffled(made, `${entry.label}:${record.stem}`).map((option, index) => ({
    ...option,
    id: LETTERS[index] ?? "D",
  }));
  const key = options.find((option) => option.whyWrong === null)?.id ?? "A";
  return {
    type: "choice",
    plan: entry.item,
    stem: record.stem,
    explanation: record.explanation,
    options,
    key,
  };
}

function numberOf(
  record: WriterRecord["number"][number],
  entry: LabelledItem,
): NumberDraft | string {
  const names = formulaNames(record.formula);
  const variants = record.variants.flatMap((givens) => {
    if (!names.every((name) => givens[name] !== undefined)) return [];
    try {
      const key = roundKey(evalFormula(record.formula, givens));
      return Math.abs(key) > MAX_VARIANT_KEY ? [] : [{ givens, key }];
    } catch {
      return [];
    }
  });
  if (variants.length === 0) return "no variant has a key that code can compute from the formula";
  const first = variants[0];
  return {
    type: "number",
    plan: entry.item,
    stem: fillTemplate(record.stem, first?.givens ?? {}),
    explanation: record.explanation,
    numberKey: {
      formula: record.formula,
      unit: record.unit,
      tolerance: record.tolerance,
      variants,
      template: record.stem,
    },
  };
}

function writtenOf(
  record: WriterRecord["written"][number],
  entry: LabelledItem,
  topic: QuestionTopic,
): WrittenDraft {
  const rubric = entry.item.atomIds.flatMap((id) => {
    const found = topic.atoms.find((atom) => atom.id === id);
    return found === undefined ? [] : [{ atomId: id, statement: found.statement }];
  });
  return {
    type: "written",
    plan: entry.item,
    stem: record.stem,
    explanation: record.explanation,
    rubric,
    modelAnswer: record.modelAnswer,
  };
}

type WrittenType = "choice" | "written" | "number";

function labelsIn(record: WriterRecord, type: WrittenType): string[] {
  const lists = { choice: record.choice, written: record.written, number: record.number };
  return lists[type].map((entry) => entry.item);
}

function unanswered(record: WriterRecord, items: readonly LabelledItem[]): string | null {
  const wanted = new Map<string, string>(items.map((entry) => [entry.label, entry.item.type]));
  const given = (["choice", "written", "number"] as const).flatMap((type) =>
    labelsIn(record, type).map((label) => ({ label, type })),
  );
  const wrong = [...wanted].filter(
    ([label, type]) =>
      given.filter((entry) => entry.label === label && entry.type === type).length !== 1,
  );
  const unknown = given.filter((entry) => !wanted.has(entry.label));
  const extra = given.filter((entry) => wanted.get(entry.label) !== entry.type);
  const named = [
    ...wrong.map(([label]) => label),
    ...unknown.map((e) => e.label),
    ...extra.map((e) => e.label),
  ];
  return named.length === 0
    ? null
    : `every planned question must be written exactly once under its own type; check ${[...new Set(named)].join(", ")}`;
}

function draftFor(
  entry: LabelledItem,
  record: WriterRecord,
  topic: QuestionTopic,
): QuestionDraft | string | undefined {
  const { type } = entry.item;
  if (type === "choice") {
    const found = record.choice.find((item) => item.item === entry.label);
    return found && choiceOf(found, entry);
  }
  if (type === "number") {
    const found = record.number.find((item) => item.item === entry.label);
    return found && numberOf(found, entry);
  }
  if (type !== "written") return `a ${type} question is not written by the question writer`;
  const found = record.written.find((item) => item.item === entry.label);
  return found && writtenOf(found, entry, topic);
}

export async function writeQuestions(request: WriteRequest, meter: Metered): Promise<Written> {
  const { items, topic, labels } = request;
  const answer = await askAgent(meter, {
    agent: "questionWriter",
    promptFolder: "questions",
    prompt: "question-writer-v1.md",
    values: {
      brief: briefBlock(request.brief),
      atoms: atomsBlock(topic, labels),
      items: itemsBlock(items, labels, request.brief.sourceLayout),
      objections: objectionsBlock(items, request.objections),
    },
    tool: writerTool,
    record: writerRecord,
    label: `question writer (${topic.name})`,
    maxTokens: WRITER_MAX_TOKENS,
    validate: (record) => unanswered(record, items),
  });
  const problems = new Map<string, string>();
  const drafts: QuestionDraft[] = [];
  for (const entry of items) {
    const made = draftFor(entry, answer.value, topic);
    if (typeof made === "string") problems.set(entry.item.id, made);
    else if (made !== undefined) drafts.push(made);
  }
  return { drafts, problems, madeBy: writerCompany(answer.model), model: answer.model };
}
