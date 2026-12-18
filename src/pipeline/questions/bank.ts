import { BadRecordError, ModelDeclinedError } from "../atoms/ask.ts";
import type { Checker, Metered, Writer } from "../atoms/deps.ts";
import { cosine } from "../atoms/packet.ts";
import { topicEmbeddings } from "../model/topic-embeddings.ts";
import { mapPool } from "../run/pool.ts";
import { joinCalls } from "../tools/join-calls.ts";
import { checkDraft } from "./checks.ts";
import { type CodeRunner, proveCodeTask } from "./code-task.ts";
import { solveCodeTask, writeCodeTasks } from "./code-task-write.ts";
import { type LabelledItem, labelPlan } from "./labels.ts";
import { planTopic } from "./plan.ts";
import { solveBlind } from "./solve.ts";
import type { Neighbour, QuestionDraft, QuestionTopic, TopicPlan } from "./types.ts";
import { formLabel } from "./types.ts";
import { type QuestionBrief, writeQuestions } from "./write.ts";

const QUESTION_DUPLICATE_SIMILARITY = 0.92;
const WRITE_CHUNK = 10;
const SOLVE_CONCURRENCY = 5;

export interface TopicBankInput {
  readonly brief: QuestionBrief;
  readonly topic: QuestionTopic;
  readonly pool: readonly Neighbour[];
  readonly runCode: CodeRunner;
  readonly checkChoiceOverlap?: boolean;
}

export interface BankedQuestion {
  readonly draft: QuestionDraft;
  readonly madeBy: Writer;
  readonly checkedBy: Checker;
  readonly writtenBy: string;
  readonly giveawayRisk: boolean;
}

interface DroppedItem {
  readonly itemId: string;
  readonly atomIds: readonly string[];
  readonly reason: string;
}

export interface TopicBank {
  readonly plan: TopicPlan;
  readonly questions: readonly BankedQuestion[];
  readonly dropped: readonly DroppedItem[];
  readonly unquestioned: readonly string[];
  readonly giveawayRisk: number;
  readonly singleForm: readonly string[];
  readonly noPractice: boolean;
}

interface Round {
  readonly accepted: readonly BankedQuestion[];
  readonly failed: ReadonlyMap<string, string>;
}

function chunks<T>(list: readonly T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
    list.slice(index * size, index * size + size),
  );
}

const sameWords = (draft: QuestionDraft): string => {
  if (draft.type === "choice") {
    const correct = draft.options.find((option) => option.id === draft.key);
    return `${draft.stem} ${correct?.text ?? ""}`;
  }
  return draft.stem;
};

interface QuestionVectors {
  readonly embed: ReturnType<typeof topicEmbeddings>;
  readonly acceptedTexts: string[];
}

async function dedupe(
  drafts: readonly QuestionDraft[],
  vectors: QuestionVectors,
  failed: Map<string, string>,
) {
  const fresh = new Set<QuestionDraft>();
  if (drafts.length === 0) return fresh;
  const embeddings = await vectors.embed([...vectors.acceptedTexts, ...drafts.map(sameWords)]);
  const seen = embeddings.slice(0, vectors.acceptedTexts.length);
  for (const [index, draft] of drafts.entries()) {
    const vector = embeddings[vectors.acceptedTexts.length + index] ?? [];
    if (seen.some((other) => cosine(other, vector) >= QUESTION_DUPLICATE_SIMILARITY)) {
      failed.set(draft.plan.id, "another item already tests nearly identical wording");
    } else {
      seen.push(vector);
      fresh.add(draft);
    }
  }
  return fresh;
}

function rejectionReason(error: unknown): string {
  if (error instanceof BadRecordError || error instanceof ModelDeclinedError) return error.message;
  throw error;
}

async function solveAll(
  drafts: readonly { draft: QuestionDraft; addresses: readonly string[] }[],
  input: TopicBankInput,
  labels: ReturnType<typeof labelPlan>,
  meter: Metered,
  madeBy: ReadonlyMap<string, { writer: Writer; model: string }>,
  final: boolean,
): Promise<{ accepted: BankedQuestion[]; failed: Map<string, string> }> {
  const accepted: BankedQuestion[] = [];
  const failed = new Map<string, string>();
  const solved = await mapPool(drafts, SOLVE_CONCURRENCY, async ({ draft, addresses }) => {
    const answer =
      draft.type === "code"
        ? solveCodeTask(draft, input.topic, labels, meter, input.runCode)
        : solveBlind(
            draft,
            input.topic,
            labels,
            addresses,
            meter,
            !!input.brief.narration,
            input.checkChoiceOverlap,
          );
    return { draft, result: await answer.catch(rejectionReason) };
  });
  for (const { draft, result } of solved) {
    const maker = madeBy.get(draft.plan.id);
    if (typeof result === "string") {
      failed.set(draft.plan.id, result);
    } else if (maker === undefined) {
      failed.set(draft.plan.id, "the writer of this question is not known");
    } else if (result.problem === null || (final && result.giveaway)) {
      accepted.push({
        draft,
        madeBy: maker.writer,
        checkedBy: result.checkedBy,
        writtenBy: maker.model,
        giveawayRisk: result.giveaway,
      });
    } else failed.set(draft.plan.id, result.problem);
  }
  return { accepted, failed };
}

interface WrittenChunk {
  readonly drafts: readonly QuestionDraft[];
  readonly problems: ReadonlyMap<string, string>;
  readonly madeBy: ReadonlyMap<string, { writer: Writer; model: string }>;
}

async function writeAll(
  items: readonly LabelledItem[],
  objections: ReadonlyMap<string, string>,
  input: TopicBankInput,
  labels: ReturnType<typeof labelPlan>,
  meter: Metered,
): Promise<WrittenChunk> {
  const request = (part: readonly LabelledItem[]) => ({
    brief: input.brief,
    topic: input.topic,
    labels,
    items: part,
    objections,
  });
  const tasks = items.filter((entry) => entry.item.type === "code");
  const rest = items.filter((entry) => entry.item.type !== "code");
  const drafts: QuestionDraft[] = [];
  const problems = new Map<string, string>();
  const madeBy = new Map<string, { writer: Writer; model: string }>();
  for (const [part, write] of [
    [rest, writeQuestions],
    [tasks, writeCodeTasks],
  ] as const) {
    if (part.length === 0) continue;
    const written = await write(request(part), meter).catch(rejectionReason);
    if (typeof written === "string") {
      for (const entry of part) problems.set(entry.item.id, written);
      continue;
    }
    for (const [id, problem] of written.problems) problems.set(id, problem);
    for (const draft of written.drafts) {
      drafts.push(draft);
      madeBy.set(draft.plan.id, { writer: written.madeBy, model: written.model });
    }
  }
  return { drafts, problems, madeBy };
}

async function writeChunk(
  items: readonly LabelledItem[],
  objections: ReadonlyMap<string, string>,
  input: TopicBankInput,
  labels: ReturnType<typeof labelPlan>,
  vectors: QuestionVectors,
  meter: Metered,
  final: boolean,
): Promise<Round> {
  const written = await writeAll(items, objections, input, labels, meter);
  const failed = new Map(written.problems);
  const checked = await joinCalls(
    written.drafts.map(async (draft) => {
      const checked = checkDraft(draft, input.topic);
      if (checked.problem !== null || draft.type !== "code") return { draft, ...checked };
      return { draft, ...checked, problem: await proveCodeTask(draft.codeKey, input.runCode) };
    }),
  );
  for (const entry of checked) {
    if (entry.problem !== null) failed.set(entry.draft.plan.id, entry.problem);
  }
  const passing = checked.filter((entry) => entry.problem === null);
  const fresh = await dedupe(
    passing.map((entry) => entry.draft),
    vectors,
    failed,
  );
  const solving = passing
    .filter((entry) => fresh.has(entry.draft))
    .map((entry) => ({ draft: entry.draft, addresses: entry.possibleAddresses }));
  const solved = await solveAll(solving, input, labels, meter, written.madeBy, final);
  for (const { draft } of solved.accepted) vectors.acceptedTexts.push(sameWords(draft));
  for (const [id, reason] of solved.failed) failed.set(id, reason);
  return { accepted: solved.accepted, failed };
}

async function runRound(
  items: readonly LabelledItem[],
  objections: ReadonlyMap<string, string>,
  input: TopicBankInput,
  labels: ReturnType<typeof labelPlan>,
  vectors: QuestionVectors,
  meter: Metered,
  final: boolean,
): Promise<Round> {
  const accepted: BankedQuestion[] = [];
  const failed = new Map<string, string>();
  for (const chunk of chunks(items, WRITE_CHUNK)) {
    const round = await writeChunk(chunk, objections, input, labels, vectors, meter, final);
    accepted.push(...round.accepted);
    for (const [id, reason] of round.failed) failed.set(id, reason);
  }
  return { accepted, failed };
}

function formsPerAtom(questions: readonly BankedQuestion[]): Map<string, Set<string>> {
  const forms = new Map<string, Set<string>>();
  for (const { draft } of questions) {
    for (const id of draft.plan.atomIds) {
      forms.set(id, (forms.get(id) ?? new Set()).add(formLabel(draft.plan)));
    }
  }
  return forms;
}

export async function buildTopicBank(input: TopicBankInput, meter: Metered): Promise<TopicBank> {
  const plan = planTopic(input.topic, input.pool);
  if (plan.items.length === 0) {
    return {
      plan,
      questions: [],
      dropped: [],
      unquestioned: [],
      giveawayRisk: 0,
      singleForm: [],
      noPractice: true,
    };
  }
  const labels = labelPlan(input.topic, plan);
  const vectors: QuestionVectors = { embed: topicEmbeddings(meter.embed), acceptedTexts: [] };
  const first = await runRound(labels.items, new Map(), input, labels, vectors, meter, false);
  const retry = labels.items.filter((entry) => first.failed.has(entry.item.id));
  const second = await runRound(retry, first.failed, input, labels, vectors, meter, true);
  const questions = [...first.accepted, ...second.accepted];
  const dropped = [...second.failed].map(([itemId, reason]) => ({
    itemId,
    atomIds: plan.items.find((entry) => entry.id === itemId)?.atomIds ?? [],
    reason,
  }));
  const forms = formsPerAtom(questions);
  const planned = new Set(plan.items.flatMap((item) => item.atomIds));
  const testable = input.topic.atoms.filter((atom) => planned.has(atom.id));
  return {
    plan,
    questions,
    dropped,
    unquestioned: testable.filter((atom) => !forms.has(atom.id)).map((atom) => atom.id),
    singleForm: testable
      .filter((atom) => (forms.get(atom.id)?.size ?? 0) === 1)
      .map((atom) => atom.id),
    giveawayRisk: questions.filter((made) => made.giveawayRisk).length,
    noPractice: questions.length === 0,
  };
}
