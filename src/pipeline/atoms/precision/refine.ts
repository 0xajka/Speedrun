import { z } from "zod";
import { ATOM_KINDS } from "../../../../contracts/course/kinds.ts";
import { askAgent, BadRecordError, ModelDeclinedError } from "../ask.ts";
import type { Candidate, TopicInput } from "../candidate.ts";
import { type CodeCheck, checkAtom, type RawAtom } from "../checks.ts";
import { type Metered, type Writer, writerCompany } from "../deps.ts";
import type { AtomBrief, LibraryPassage } from "../library.ts";
import { PromptBlock, prompt } from "../prompt.ts";
import { matchQuote } from "../quote.ts";
import { toolFor } from "../records.ts";
import { briefBlock, topicBlock } from "../render.ts";
import { type RefinementNeed, refinementNeed, sentencesOf } from "./atomicity.ts";
import { claimProblem, quoteProblem, SOURCE_WORDING } from "./support.ts";

type Repair = RefinementNeed | "use the source wording";

export interface ExtractionOptions {
  readonly precision?: "standard" | "fine";
  readonly refineAll?: boolean;
}

export interface WrittenCandidate extends Candidate {
  readonly madeBy: Writer;
  readonly refinement?: {
    readonly reason: Repair;
    readonly parent: string;
    readonly quote: string;
  };
}

export interface Refused {
  readonly statement: string;
  readonly check: string;
}

interface Candidates {
  readonly passing: WrittenCandidate[];
  readonly refused: Refused[];
}

const TARGET_LIMIT = 8;
const CLAIM_LIMIT = 6;
const MAX_TOKENS = 8000;
const requiredText = z.string().trim().min(1);
const claimRecord = z.strictObject({
  statement: requiredText.max(600),
  kind: z.enum(ATOM_KINDS),
  quote: requiredText.max(2000),
});
const refinementRecord = z.strictObject({
  refinements: z
    .array(
      z.strictObject({
        atom: requiredText,
        claims: z.array(claimRecord).max(CLAIM_LIMIT),
      }),
    )
    .max(TARGET_LIMIT),
});
const refinementTool = toolFor(
  "refinements",
  "Independently testable claims for each atom",
  refinementRecord,
);

export function checkParent(
  atom: RawAtom,
  packet: ReadonlyMap<string, LibraryPassage>,
  options: ExtractionOptions,
): CodeCheck {
  if (options.precision !== "fine") return checkAtom(atom, packet);
  const sentences = sentencesOf(atom.statement);
  if (sentences.length > CLAIM_LIMIT) return { kind: "refuse", check: "within refinement limit" };
  const checks = sentences.map((statement) => checkAtom({ ...atom, statement }, packet));
  return checks.find((check) => check.kind === "refuse") ?? checks[0] ?? checkAtom(atom, packet);
}

interface Target {
  readonly parent: WrittenCandidate;
  readonly label: string;
  readonly need: Repair;
}

function targetBlock({ label, parent, need }: Target) {
  const atom = prompt`Atom ${PromptBlock.reference(label)} from passage ${PromptBlock.reference(parent.passage.label)}
Reason for review: ${need}
Kind: ${parent.kind}
Statement: ${parent.statement}
Exact evidence: ${parent.quote}`;
  if (parent.notation === null) return atom;
  return prompt`${atom}
Original notation: ${parent.notation.text}`;
}

async function replacements(
  brief: AtomBrief,
  topic: TopicInput,
  targets: readonly Target[],
  meter: Metered,
) {
  const answer = await askAgent(meter, {
    agent: "atomExtractor",
    prompt: "atom-refine-v1.md",
    values: {
      brief: briefBlock(brief),
      topic: topicBlock(topic),
      atoms: PromptBlock.join(targets.map(targetBlock), "\n\n"),
    },
    tool: refinementTool,
    record: refinementRecord,
    retryFeedback: true,
    label: `atom refinement (${topic.type})`,
    maxTokens: MAX_TOKENS,
    validate: ({ refinements }) => {
      const labels = new Set(refinements.map((item) => item.atom));
      return refinements.length === targets.length && targets.every((t) => labels.has(t.label))
        ? null
        : "one refinement for each requested atom";
    },
  });
  return {
    writer: writerCompany(answer.model),
    claims: new Map(answer.value.refinements.map((item) => [item.atom, item.claims])),
  };
}

function screen(candidate: WrittenCandidate, evidence: string, result: Candidates) {
  const check =
    quoteProblem(candidate.quote, candidate.passage.text) ?? claimProblem(candidate, evidence);
  if (check) result.refused.push({ statement: candidate.statement, check });
  else result.passing.push(candidate);
}

function addClaims(
  target: Target,
  answer: Awaited<ReturnType<typeof replacements>>,
  result: Candidates,
) {
  const { parent, label } = target;
  const claims = answer.claims.get(label) ?? [];
  if (claims.length === 0) {
    result.refused.push({ statement: parent.statement, check: "no supported refinement" });
    return;
  }
  for (const claim of claims) {
    const match = matchQuote(claim.quote, parent.quote);
    if (match.kind !== "found") {
      result.refused.push({
        statement: claim.statement,
        check: "quote found in the original evidence",
      });
      continue;
    }
    screen(
      {
        ...parent,
        ...claim,
        quote: match.quote,
        madeBy: answer.writer,
        refinement: { reason: target.need, parent: parent.statement, quote: parent.quote },
      },
      parent.quote,
      result,
    );
  }
}

function repairFor(parent: WrittenCandidate): Repair | null {
  const need = refinementNeed(parent);
  if (need || quoteProblem(parent.quote, parent.passage.text)) return need;
  return claimProblem(parent) === SOURCE_WORDING ? "use the source wording" : null;
}

function targetsFor(candidates: readonly WrittenCandidate[]) {
  const targets = new Map<WrittenCandidate, Target>();
  for (const parent of candidates) {
    const need = repairFor(parent);
    if (need) targets.set(parent, { parent, label: `r${targets.size + 1}`, need });
  }
  return targets;
}

async function refineBatch(
  brief: AtomBrief,
  topic: TopicInput,
  targets: readonly Target[],
  meter: Metered,
) {
  if (!targets.length) return null;
  try {
    return await replacements(brief, topic, targets, meter);
  } catch (error) {
    if (error instanceof BadRecordError) return { check: "invalid refinement record twice" };
    if (error instanceof ModelDeclinedError) return { check: "refinement declined" };
    throw error;
  }
}

export async function refineAtoms(
  brief: AtomBrief,
  topic: TopicInput,
  checked: Candidates,
  meter: Metered,
  refineAll = false,
): Promise<Candidates> {
  const result: Candidates = { passing: [], refused: [...checked.refused] };
  const targets = targetsFor(checked.passing);
  const all = [...targets.values()];
  const replies = new Map<Target, Awaited<ReturnType<typeof refineBatch>>>();
  for (let i = 0; i < all.length; i += TARGET_LIMIT) {
    meter.signal?.throwIfAborted();
    const batch = all.slice(i, i + TARGET_LIMIT);
    const answer = await refineBatch(brief, topic, batch, meter);
    for (const target of batch) replies.set(target, answer);
    if (!refineAll) break;
  }
  for (const parent of checked.passing) {
    const target = targets.get(parent);
    const answer = target && replies.get(target);
    if (!target) screen(parent, parent.quote, result);
    else if (!answer) {
      result.refused.push({ statement: parent.statement, check: "refinement limit reached" });
    } else if ("check" in answer)
      result.refused.push({ statement: parent.statement, check: answer.check });
    else addClaims(target, answer, result);
  }
  return result;
}
