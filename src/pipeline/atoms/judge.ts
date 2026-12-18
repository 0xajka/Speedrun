import { askAgent } from "./ask.ts";
import type { Candidate, TopicInput } from "./candidate.ts";
import { refusedBy } from "./checks.ts";
import { type Checker, checkerCompany, type Metered } from "./deps.ts";
import { type AtomBrief, compareLabels, type LibraryPassage } from "./library.ts";
import { passageBlocks } from "./packet.ts";
import { openingCondition } from "./precision/atomicity.ts";
import type { ExtractionOptions, Refused } from "./precision/refine.ts";
import { claimProblem, quoteProblem } from "./precision/support.ts";
import { PromptBlock, prompt } from "./prompt.ts";
import { matchQuote } from "./quote.ts";
import { type JudgeRecord, judgeRecord, toolFor } from "./records.ts";
import { briefBlock, topicBlock } from "./render.ts";

type AtomStatus = "kept" | "fixed" | "dropped" | "disputed";

export interface JudgedAtom {
  readonly statement: string;
  readonly status: AtomStatus;
  readonly conflictQuote: string | null;
  readonly conflictPassageId: string | null;
}

export interface Judged {
  readonly atoms: readonly JudgedAtom[];
  readonly checkedBy: Checker;
  readonly refused?: readonly Refused[];
}

const JUDGE_MAX_TOKENS = 8000;
const judgeTool = toolFor("verdicts", "One verdict per atom", judgeRecord);

const label = (index: number) => `a${index + 1}`;

function atomsBlock(candidates: readonly Candidate[]) {
  return PromptBlock.join(
    candidates.map((candidate, index) => {
      const atom = prompt`Atom a${index + 1} (kind ${candidate.kind}, from passage ${PromptBlock.reference(candidate.passage.label)}):
${candidate.statement}
Its quote:
${candidate.quote}`;
      const notation = candidate.notation;
      if (notation === null) return atom;
      const header =
        notation.format === "latex"
          ? prompt`Its notation (latex):`
          : prompt`Its notation (code). Language:
${notation.language}
Code:`;
      return prompt`${atom}
${header}
${notation.text}`;
    }),
    "\n\n",
  );
}

function verdictProblem(record: JudgeRecord, count: number): string | null {
  const seen = record.verdicts.map((verdict) => verdict.atom);
  const wanted = Array.from({ length: count }, (_, index) => label(index));
  const missing = wanted.filter((name) => !seen.includes(name));
  const unknown = seen.filter((name) => !wanted.includes(name));
  const twice = seen.filter((name, index) => seen.indexOf(name) !== index);
  const unfixed = record.verdicts.filter(
    (verdict) => verdict.verdict === "fix" && !verdict.fixedStatement?.trim(),
  );
  const problems = [
    missing.length > 0 ? `no verdict for ${missing.join(", ")}` : null,
    unknown.length > 0 ? `verdicts for unknown atoms ${unknown.join(", ")}` : null,
    twice.length > 0 ? `two verdicts for ${twice.join(", ")}` : null,
    unfixed.length > 0
      ? `a fix with no corrected sentence for ${unfixed.map((v) => v.atom).join(", ")}`
      : null,
  ].filter((problem) => problem !== null);
  return problems.length === 0 ? null : problems.join("; ");
}

type Verdict = JudgeRecord["verdicts"][number];

function conflictOf(
  verdict: Verdict,
  byLabel: ReadonlyMap<string, LibraryPassage>,
  candidate: Candidate | null,
) {
  const none = { conflictQuote: null, conflictPassageId: null };
  const passage = verdict.conflictPassage ? byLabel.get(verdict.conflictPassage) : undefined;
  const match =
    passage && verdict.conflictQuote ? matchQuote(verdict.conflictQuote, passage.text) : null;
  if (!passage || match?.kind !== "found") return none;
  if (candidate) {
    if (passage.id === candidate.passage.id || quoteProblem(match.quote, passage.text)) return none;
    const condition = openingCondition(candidate.statement).toLowerCase();
    const other = openingCondition(match.quote).toLowerCase();
    if (condition && other && condition !== other) return none;
  }
  return { conflictQuote: match.quote, conflictPassageId: passage.id };
}

function applyVerdict(
  candidate: Candidate,
  verdict: Verdict,
  byLabel: ReadonlyMap<string, LibraryPassage>,
  refusals: Refused[] | null,
): JudgedAtom {
  const none = { conflictQuote: null, conflictPassageId: null };
  if (verdict.verdict === "drop") {
    refusals?.push({ statement: candidate.statement, check: `judge dropped: ${verdict.reason}` });
    return { statement: candidate.statement, status: "dropped", ...none };
  }
  if (verdict.verdict === "keep")
    return { statement: candidate.statement, status: "kept", ...none };
  if (verdict.verdict === "disputed") {
    const conflict = conflictOf(verdict, byLabel, refusals ? candidate : null);
    if (refusals && !conflict.conflictPassageId) {
      refusals.push({
        statement: candidate.statement,
        check: "dispute quotes another displayed passage under the same conditions",
      });
      return { statement: candidate.statement, status: "dropped", ...none };
    }
    return { statement: candidate.statement, status: "disputed", ...conflict };
  }
  const fixed = verdict.fixedStatement?.trim() ?? "";
  const check = refusals
    ? claimProblem({ ...candidate, statement: fixed }, candidate.statement)
    : refusedBy(fixed);
  if (check === null) return { statement: fixed, status: "fixed", ...none };
  refusals?.push({ statement: fixed, check: `judge correction: ${check}` });
  return { statement: candidate.statement, status: "dropped", ...none };
}

async function judgeBatch(
  brief: AtomBrief,
  topic: TopicInput,
  candidates: readonly Candidate[],
  byLabel: ReadonlyMap<string, LibraryPassage>,
  meter: Metered,
  options: ExtractionOptions = {},
): Promise<Judged> {
  const cited = [...new Map(candidates.map((c) => [c.passage.id, c.passage])).values()].sort(
    (a, b) => compareLabels(a.label, b.label),
  );
  const answer = await askAgent(meter, {
    agent: "atomJudge",
    prompt: options.precision === "fine" ? "atom-judge-fine-v1.md" : "atom-judge-v1.md",
    values: {
      brief: briefBlock(brief),
      topic: topicBlock(topic),
      passages: passageBlocks(cited),
      atoms: atomsBlock(candidates),
    },
    tool: judgeTool,
    record: judgeRecord,
    retryFeedback: options.precision === "fine",
    label: `atom judge (${topic.type})`,
    maxTokens: JUDGE_MAX_TOKENS,
    validate: (record) => verdictProblem(record, candidates.length),
  });
  const verdicts = new Map(answer.value.verdicts.map((verdict) => [verdict.atom, verdict]));
  const fine = options.precision === "fine";
  const shown = fine ? new Map(cited.map((passage) => [passage.label, passage])) : byLabel;
  const refused: Refused[] = [];
  const atoms = candidates.map((candidate, index) => {
    const verdict = verdicts.get(label(index));
    if (verdict === undefined) throw new Error(`judgeAtoms: no verdict for ${label(index)}`);
    return applyVerdict(candidate, verdict, shown, fine ? refused : null);
  });
  const checkedBy = checkerCompany(meter, "atomJudge", answer.model);
  return fine ? { atoms, checkedBy, refused } : { atoms, checkedBy };
}
const CLAIMS_PER_REVIEW = 24;

export async function judgeAtoms(
  brief: AtomBrief,
  topic: TopicInput,
  candidates: readonly Candidate[],
  byLabel: ReadonlyMap<string, LibraryPassage>,
  meter: Metered,
  options: ExtractionOptions = {},
): Promise<Judged> {
  if (options.precision !== "fine" || candidates.length <= CLAIMS_PER_REVIEW)
    return judgeBatch(brief, topic, candidates, byLabel, meter, options);
  const batches: Judged[] = [];
  for (let i = 0; i < candidates.length; i += CLAIMS_PER_REVIEW) {
    meter.signal?.throwIfAborted();
    const batch = candidates.slice(i, i + CLAIMS_PER_REVIEW);
    batches.push(await judgeBatch(brief, topic, batch, byLabel, meter, options));
  }
  const checkedBy = batches[0]?.checkedBy;
  if (!checkedBy || batches.some((b) => b.checkedBy !== checkedBy))
    throw new Error("judgeAtoms: inconsistent checker across batches");
  return {
    checkedBy,
    atoms: batches.flatMap((b) => b.atoms),
    refused: batches.flatMap((b) => b.refused ?? []),
  };
}
