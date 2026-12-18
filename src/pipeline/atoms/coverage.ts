import { askAgent } from "./ask.ts";
import type { Checker, Metered } from "./deps.ts";
import { ATOM_DUPLICATE_SIMILARITY } from "./extract.ts";
import type { AtomBrief, SealedItem } from "./library.ts";
import { examineInBatches, scoreAnswers } from "./mapping/exam.ts";
import { cosine } from "./packet.ts";
import { claimKey } from "./precision/duplicates.ts";
import type { ExtractionOptions } from "./precision/refine.ts";
import { PromptBlock, prompt } from "./prompt.ts";
import { type CoverageRecord, coverageRecord, toolFor } from "./records.ts";
import { briefBlock, objectivesBlock } from "./render.ts";

export const TAUGHT_STATUSES: ReadonlySet<string> = new Set(["kept", "fixed", "disputed"]);

interface CoverageAtom {
  readonly kind?: string;
  readonly id: string;
  readonly statement: string;
  readonly status: string;
  readonly embedding: readonly number[] | null;
}

export interface CoverageTopic {
  readonly id: string;
  readonly name: string;
  readonly learnerCan: string | null;
  readonly status: string;
  readonly atoms: readonly CoverageAtom[];
}

type Gap =
  | { readonly kind: "objective"; readonly objective: string }
  | { readonly kind: "question"; readonly missing: string }
  | { readonly kind: "topic"; readonly topic: string };

export interface Coverage {
  readonly objectives: { readonly covered: number; readonly total: number };
  readonly sealed: {
    readonly answerable: number;
    readonly inScope: number;
    readonly outOfScope: number;
    readonly test: string;
  };
  readonly untaught: readonly string[];
  readonly gaps: readonly Gap[];
  readonly line: string;
  readonly checkedBy: Checker | null;
}

export interface CoverageResult {
  readonly coverage: Coverage;
  readonly answers?: readonly { readonly id: string; readonly atoms: readonly string[] }[];
  readonly superseded: readonly { readonly id: string; readonly by: string }[];
}

const COVERAGE_MAX_TOKENS = 8000;
const coverageTool = toolFor(
  "coverage",
  "Objectives covered and questions answered",
  coverageRecord,
);

export function crossTopicRepeats(
  topics: readonly CoverageTopic[],
  options: ExtractionOptions = {},
) {
  const seen: { topicId: string; id: string; vector: readonly number[] }[] = [];
  const first = new Map<string, { topicId: string; id: string }>();
  const superseded: { id: string; by: string }[] = [];
  const taught = topics
    .filter((topic) => topic.status !== "held_out")
    .flatMap((topic) =>
      topic.atoms
        .filter((atom) => TAUGHT_STATUSES.has(atom.status))
        .map((atom) => ({ atom, topicId: topic.id })),
    );
  for (const { atom, topicId } of taught) {
    if (options.precision === "fine") {
      const key = claimKey(atom);
      const twin = first.get(key);
      if (!twin) first.set(key, { topicId, id: atom.id });
      else if (twin.topicId !== topicId) superseded.push({ id: atom.id, by: twin.id });
      continue;
    }
    const vector = atom.embedding;
    if (!vector) continue;
    const twin = seen.find(
      (other) =>
        other.topicId !== topicId && cosine(other.vector, vector) >= ATOM_DUPLICATE_SIMILARITY,
    );
    if (twin === undefined) seen.push({ topicId, id: atom.id, vector });
    else superseded.push({ id: atom.id, by: twin.id });
  }
  return superseded;
}

interface Labelled {
  readonly topics: {
    label: string;
    topic: CoverageTopic;
    atoms: { label: string; atom: CoverageAtom }[];
  }[];
}

function labelTaught(topics: readonly CoverageTopic[], gone: ReadonlySet<string>): Labelled {
  let next = 0;
  const shown = topics
    .map((topic) => ({
      topic,
      atoms: topic.atoms.filter((atom) => TAUGHT_STATUSES.has(atom.status) && !gone.has(atom.id)),
    }))
    .filter(({ topic, atoms }) => topic.status !== "held_out" && atoms.length > 0);
  return {
    topics: shown.map(({ topic, atoms }, index) => ({
      label: `t${index + 1}`,
      topic,
      atoms: atoms.map((atom) => {
        next += 1;
        return { label: `a${next}`, atom };
      }),
    })),
  };
}

function topicsBlock(labelled: Labelled) {
  return PromptBlock.join(
    labelled.topics.map(({ label, topic, atoms }) =>
      PromptBlock.join(
        [
          prompt`Topic ${PromptBlock.reference(label)}: ${topic.name}`,
          ...(topic.learnerCan ? [prompt`The learner can: ${topic.learnerCan}`] : []),
          ...atoms.map(
            (item) => prompt`  ${PromptBlock.reference(item.label)}: ${item.atom.statement}`,
          ),
        ],
        "\n",
      ),
    ),
    "\n\n",
  );
}

const questionsBlock = (sealed: readonly SealedItem[]) =>
  PromptBlock.join(
    sealed.map(
      (item) => prompt`Question ${PromptBlock.reference(item.label)}:
${item.text}`,
    ),
    "\n\n",
  );

function recordProblem(record: CoverageRecord, brief: AtomBrief, sealed: readonly SealedItem[]) {
  const once = (seen: readonly string[], wanted: readonly string[], what: string) => {
    const ok =
      seen.length === wanted.length &&
      wanted.every((name) => seen.filter((s) => s === name).length === 1);
    return ok ? null : `every ${what} must appear exactly once`;
  };
  const problems = [
    once(
      record.objectives.map((item) => item.objective),
      brief.objectives.map((o) => o.label),
      "objective",
    ),
    once(
      record.questions.map((item) => item.question),
      sealed.map((item) => item.label),
      "question",
    ),
  ].filter((problem) => problem !== null);
  return problems.length === 0 ? null : problems.join("; ");
}

const sealedTestName = (brief: AtomBrief) =>
  brief.goalKind === "exam" ? "released exam questions" : "sealed questions";

export function coverageLine(
  objectives: Coverage["objectives"],
  sealed: Coverage["sealed"],
): string {
  const objectivePart =
    objectives.total === 0
      ? "No outline objectives to check."
      : `Covers ${objectives.covered} of ${objectives.total} in-scope objectives.`;
  const sealedPart =
    sealed.inScope === 0
      ? "No sealed questions to test against."
      : `Answers ${sealed.answerable} of ${sealed.inScope} ${sealed.test}.`;
  return `${objectivePart} ${sealedPart}`;
}

async function examine(
  brief: AtomBrief,
  labelled: Labelled,
  sealed: readonly SealedItem[],
  meter: Metered,
) {
  return askAgent(meter, {
    agent: "coverageExaminer",
    prompt: "coverage-examiner-v1.md",
    values: {
      brief: briefBlock(brief),
      objectives: objectivesBlock(brief.objectives),
      topics:
        labelled.topics.length === 0 ? prompt`No topic has a checked atom.` : topicsBlock(labelled),
      questions: sealed.length === 0 ? prompt`No sealed questions.` : questionsBlock(sealed),
    },
    tool: coverageTool,
    record: coverageRecord,
    label: "coverage examiner",
    maxTokens: COVERAGE_MAX_TOKENS,
    validate: (record) => recordProblem(record, brief, sealed),
  });
}

export async function examineCoverage(
  brief: AtomBrief,
  topics: readonly CoverageTopic[],
  sealed: readonly SealedItem[],
  meter: Metered,
  options: ExtractionOptions = {},
): Promise<CoverageResult> {
  const fine = options.precision === "fine";
  const assessable = fine
    ? topics.map((topic) => ({
        ...topic,
        atoms: topic.atoms.filter((atom) => atom.kind !== "misconception"),
      }))
    : topics;
  const superseded = crossTopicRepeats(assessable, options);
  const labelled = labelTaught(assessable, new Set(superseded.map((item) => item.id)));
  const shown = new Set(labelled.topics.map((item) => item.topic.id));
  const untaught = topics.filter((topic) => !shown.has(topic.id)).map((topic) => topic.name);
  const topicLabels = new Set(labelled.topics.map((item) => item.label));
  const ids = new Map(
    labelled.topics.flatMap((t) => t.atoms.map(({ label, atom }) => [label, atom.id] as const)),
  );
  const record = await examineInBatches(brief, sealed, meter, fine, (group, items) =>
    examine(group, labelled, items, meter),
  );
  const coveredBy = new Map(
    record.objectives.map((item) => [
      item.objective,
      item.topics.filter((t) => topicLabels.has(t)),
    ]),
  );
  const uncovered = brief.objectives.filter((o) => (coveredBy.get(o.label) ?? []).length === 0);
  const score = scoreAnswers(ids, sealed, record, fine);
  const objectives = {
    covered: brief.objectives.length - uncovered.length,
    total: brief.objectives.length,
  };
  const sealedCounts = { ...score.counts, test: sealedTestName(brief) };
  const gaps: Gap[] = [
    ...uncovered.map((o) => ({ kind: "objective" as const, objective: o.name })),
    ...score.gaps,
    ...untaught.map((name) => ({ kind: "topic" as const, topic: name })),
  ];
  return {
    superseded,
    ...(score.answers && { answers: score.answers }),
    coverage: {
      objectives,
      sealed: sealedCounts,
      untaught,
      gaps,
      line: coverageLine(objectives, sealedCounts),
      checkedBy: record.checkedBy,
    },
  };
}
