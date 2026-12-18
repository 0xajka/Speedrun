import { type AtomDeps, meter } from "../../../src/pipeline/atoms/deps.ts";
import { hiddenQuestions, questionKey } from "../../../src/pipeline/goal/depth/holdout.ts";
import type { CourseMaterial } from "../../../src/pipeline/goal/depth/run.ts";
import {
  type BankedQuestion,
  buildTopicBank,
  type TopicBank,
} from "../../../src/pipeline/questions/bank.ts";
import type { SourceLayout } from "../../../src/pipeline/questions/labels.ts";
import { TAUGHT } from "../../../src/pipeline/questions/plan.ts";
import type { QuestionAtom, QuestionTopic } from "../../../src/pipeline/questions/types.ts";
import { mapPool } from "../../../src/pipeline/run/pool.ts";
import { CodeWorker } from "./code-worker.ts";
import type { Verified } from "./lesson-index.ts";
import type { Exam } from "./practice.ts";
import type { ApprovedScripts } from "./scripts.ts";
import { screenedTranscripts } from "./transfer.ts";
import type { Attempt } from "./workspace.ts";

export function questionTopics(
  { organized, index }: Pick<CourseMaterial, "organized" | "index">,
  verified: readonly Pick<Verified[number], "atom" | "statement">[],
) {
  const bound = new Map(verified.map((ref) => [ref.atom, ref.statement]));
  if (bound.size !== verified.length) throw new Error("questions: duplicate verified claim");
  const byId = new Map(organized.topics.map((topic) => [topic.id, topic]));
  const topics = organized.order.map((id): QuestionTopic => {
    const topic = byId.get(id);
    if (!topic) throw new Error(`questions: unknown topic ${id}`);
    const atoms = topic.atoms.map((item): QuestionAtom => {
      const atom = index.get(item.id);
      if (
        !atom ||
        !TAUGHT.has(atom.status) ||
        atom.kind !== item.kind ||
        atom.statement !== item.statement ||
        bound.get(item.id) !== atom.statement
      )
        throw new Error(`questions: missing or changed claim ${item.id}`);
      bound.delete(item.id);
      const { statement, kind, status, notation, embedding } = atom;
      return { id: item.id, statement, kind, status, notation, embedding };
    });
    return { id, name: topic.name, type: topic.type, learnerCan: topic.learnerCan, atoms };
  });
  if (bound.size) throw new Error("questions: verified claims missing from the teaching order");
  return topics;
}

export function publishableQuestions(banks: readonly TopicBank[], reserved: readonly string[]) {
  const heldOut = hiddenQuestions(reserved.map((text) => ({ text })));
  const seen = new Set<string>();
  const accepted: BankedQuestion[] = [];
  const omitted = [];
  for (const q of banks.flatMap((bank) => bank.questions)) {
    const { stem, plan } = q.draft;
    const key = questionKey(stem);
    let reason: string | undefined;
    if (q.giveawayRisk) reason = "wording giveaway";
    else if (heldOut(stem)) reason = "repeats a lesson question";
    else if (seen.has(key)) reason = "duplicate question";
    if (reason) {
      omitted.push({ itemId: plan.id, atomIds: plan.atomIds, reason });
      continue;
    }
    seen.add(key);
    accepted.push(q);
  }
  const covered = new Set(accepted.flatMap((q) => q.draft.plan.atomIds));
  const required = new Set(banks.flatMap((bank) => bank.plan.items.flatMap((p) => p.atomIds)));
  const missing = [...required].filter((id) => !covered.has(id));
  return { accepted, omitted, missing };
}

export async function buildPracticeBank(
  run: Attempt,
  deps: AtomDeps,
  lesson: {
    material: CourseMaterial;
    references: Verified;
    scripts: ApprovedScripts;
    exam: Exam;
    sourceLayout: SourceLayout;
    checkChoiceOverlap: boolean;
  },
  concurrency: number,
) {
  run.step("questions");
  const { material, references: verified, scripts, exam } = lesson;
  const topics = questionTopics(material, verified);
  const { goal, audience, depth } = material.brief;
  const transcriptFor = screenedTranscripts(verified, scripts);
  const { runCode, close } = new CodeWorker(deps.signal);
  const banks = await mapPool(topics, concurrency, (topic) => {
    deps.signal?.throwIfAborted();
    const claims = topic.atoms.filter((atom) => atom.kind !== "misconception");
    const narration = transcriptFor(claims.map((a) => a.id))
      .map((s) => s.text)
      .join("\n\n");
    const brief = { goal, audience, depth, narration, sourceLayout: lesson.sourceLayout };
    const pool = topics.flatMap((other) =>
      other.id === topic.id
        ? []
        : other.atoms
            .filter((atom) => atom.kind !== "misconception")
            .map((atom) => ({ topicName: other.name, atom })),
    );
    return buildTopicBank(
      { brief, topic, pool, runCode, checkChoiceOverlap: lesson.checkChoiceOverlap },
      meter(deps),
    );
  }).finally(close);
  const reserved = [
    ...exam.map((q) => q.question),
    ...scripts.exchanges.flatMap(({ exchange }) => (exchange ? [exchange.cue] : [])),
  ];
  const { accepted, omitted, missing } = publishableQuestions(banks, reserved);
  const dropped = banks.flatMap((b) => b.dropped);
  run.output.write("06-bank.json", {
    format: "practice-bank-v1",
    planned: banks.reduce((count, b) => count + b.plan.items.length, 0),
    questions: accepted.map(({ draft: { plan, ...question }, checkedBy }, index) => ({
      id: `b${index + 1}`,
      itemId: plan.id,
      atomIds: plan.atomIds,
      form: plan.form ?? question.type,
      ...question,
      checkedBy,
    })),
    dropped: [...dropped, ...omitted],
    missing,
  });
  run.output.log(
    `questions: ${accepted.length} approved, ${dropped.length + omitted.length} omitted, ${missing.length} atoms without practice`,
  );
  return { accepted, missing };
}
