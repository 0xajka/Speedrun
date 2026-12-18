import { topicEmbeddings } from "../model/topic-embeddings.ts";
import type { AtomKind, TopicInput } from "./candidate.ts";

export type { TopicInput } from "./candidate.ts";

import { askAgent, BadRecordError, ModelDeclinedError } from "./ask.ts";
import type { RawAtom } from "./checks.ts";
import { type Checker, type Metered, type Writer, writerCompany } from "./deps.ts";
import { type JudgedAtom, judgeAtoms } from "./judge.ts";
import type { AtomBrief, Library, LibraryPassage } from "./library.ts";
import type { Notation } from "./notation/notation.ts";
import { buildPacket, cosine, passageBlocks } from "./packet.ts";
import { claimKey, distinctVerdicts } from "./precision/duplicates.ts";
import {
  checkParent,
  type ExtractionOptions,
  type Refused,
  refineAtoms,
  type WrittenCandidate,
} from "./precision/refine.ts";
import { PromptBlock, prompt } from "./prompt.ts";
import { matchQuote } from "./quote.ts";
import { extractedAtomsRecord, recopiedQuotesRecord, toolFor } from "./records.ts";
import { briefBlock, topicBlock } from "./render.ts";

export const ATOM_DUPLICATE_SIMILARITY = 0.95;
const EXTRACT_MAX_TOKENS = 12000;

export interface CheckedAtom extends JudgedAtom {
  readonly refinement?: WrittenCandidate["refinement"];
  readonly beforeCorrection?: string;
  readonly kind: AtomKind;
  readonly quote: string;
  readonly passageId: string;
  readonly sourceDate: string | null;
  readonly notation: Notation | null;
  readonly madeBy: Writer;
  readonly checkedBy: Checker;
  readonly embedding: readonly number[];
}

export interface TopicAtoms {
  readonly packet: readonly string[];
  readonly atoms: readonly CheckedAtom[];
  readonly refused: readonly Refused[];
  readonly requests: readonly string[];
  readonly heldOut: string | null;
}

const extractTool = toolFor("atoms", "Atoms taken from the passages", extractedAtomsRecord);
const recopyTool = toolFor("quotes", "Quotes copied again", recopiedQuotesRecord);

async function extract(
  brief: AtomBrief,
  topic: TopicInput,
  packet: LibraryPassage[],
  meter: Metered,
  options: ExtractionOptions,
) {
  return askAgent(meter, {
    agent: "atomExtractor",
    prompt: options.precision === "fine" ? "atom-extractor-fine-v1.md" : "atom-extractor-v1.md",
    values: { brief: briefBlock(brief), topic: topicBlock(topic), passages: passageBlocks(packet) },
    tool: extractTool,
    record: extractedAtomsRecord,
    retryFeedback: options.precision === "fine",
    label: `atom extractor (${topic.type})`,
    maxTokens: EXTRACT_MAX_TOKENS,
  });
}

interface NearMiss {
  readonly atom: RawAtom;
  readonly passage: LibraryPassage;
  readonly notation: Notation | null;
}

async function recopy(topic: TopicInput, misses: readonly NearMiss[], meter: Metered) {
  const labelled = misses.map((miss, index) => ({ ...miss, label: `r${index + 1}` }));
  const atoms = PromptBlock.join(
    labelled.map(
      ({ label, atom, passage }) =>
        prompt`Atom ${PromptBlock.reference(label)} (from passage ${PromptBlock.reference(passage.label)}):
${atom.statement}
The quote given before:
${atom.quote}`,
    ),
    "\n\n",
  );
  const passages = [...new Map(misses.map((miss) => [miss.passage.id, miss.passage])).values()];
  const answer = await askAgent(meter, {
    agent: "atomExtractor",
    prompt: "atom-recopy-v1.md",
    values: { topic: topicBlock(topic), atoms: atoms, passages: passageBlocks(passages) },
    tool: recopyTool,
    record: recopiedQuotesRecord,
    label: `atom extractor re-copy (${topic.type})`,
    maxTokens: EXTRACT_MAX_TOKENS,
  });
  const quotes = new Map(answer.value.quotes.map((item) => [item.atom, item.quote]));
  return labelled.map((miss) => ({ ...miss, quote: quotes.get(miss.label) ?? "" }));
}

async function withoutDuplicates(
  candidates: readonly WrittenCandidate[],
  embed: ReturnType<typeof topicEmbeddings>,
  options: ExtractionOptions,
) {
  const fine = options.precision === "fine";
  const vectors = fine ? [] : await embed(candidates.map((candidate) => candidate.statement));
  const keys = new Set<string>();
  const kept: WrittenCandidate[] = [];
  const seenVectors: (readonly number[])[] = [];
  const refused: Refused[] = [];
  candidates.forEach((candidate, index) => {
    const vector = vectors[index] ?? [];
    const key = fine ? claimKey(candidate) : null;
    const twin =
      key === null
        ? seenVectors.some((previous) => cosine(previous, vector) >= ATOM_DUPLICATE_SIMILARITY)
        : keys.has(key);
    if (twin) refused.push({ statement: candidate.statement, check: "not a repeat in its topic" });
    else {
      kept.push(candidate);
      if (key === null) seenVectors.push(vector);
      else keys.add(key);
    }
  });
  return { candidates: kept, refused };
}

async function codeChecked(
  extracted: Awaited<ReturnType<typeof extract>>,
  packet: ReadonlyMap<string, LibraryPassage>,
  topic: TopicInput,
  meter: Metered,
  options: ExtractionOptions,
) {
  const madeBy = writerCompany(extracted.model);
  const refused: Refused[] = [];
  const passing: WrittenCandidate[] = [];
  const misses: NearMiss[] = [];
  for (const atom of extracted.value.atoms) {
    const result = checkParent(atom, packet, options);
    if (result.kind === "refuse") refused.push({ statement: atom.statement, check: result.check });
    else if (result.kind === "recopy") {
      misses.push({ atom, passage: result.passage, notation: result.notation });
    } else
      passing.push({
        ...atom,
        madeBy,
        quote: result.quote,
        passage: result.passage,
        notation: result.notation,
      });
  }
  const recopied = misses.length === 0 ? [] : await recopyOrRefuse(topic, misses, meter);
  for (const { atom, passage, quote, notation } of recopied) {
    const match = matchQuote(quote, passage.text);
    if (match.kind === "found") {
      passing.push({ ...atom, quote: match.quote, passage, notation, madeBy });
    } else refused.push({ statement: atom.statement, check: "quote found after one re-copy" });
  }
  return { passing, refused };
}

async function recopyOrRefuse(topic: TopicInput, misses: readonly NearMiss[], meter: Metered) {
  try {
    return await recopy(topic, misses, meter);
  } catch (error) {
    if (error instanceof BadRecordError || error instanceof ModelDeclinedError) {
      return misses.map((miss) => ({ ...miss, quote: "" }));
    }
    throw error;
  }
}

function heldOutReason(error: unknown, agent: string): string | null {
  if (error instanceof ModelDeclinedError) return `the ${agent} declined`;
  if (error instanceof BadRecordError) return `the ${agent} did not return its record twice`;
  return null;
}

async function checkedAtoms(
  judged: Awaited<ReturnType<typeof judgeAtoms>>,
  candidates: readonly WrittenCandidate[],
  embed: ReturnType<typeof topicEmbeddings>,
): Promise<CheckedAtom[]> {
  const vectors = await embed(judged.atoms.map((atom) => atom.statement));
  return judged.atoms.map((atom, index) => {
    const candidate = candidates[index];
    if (candidate === undefined) throw new Error("extractTopic: a judged atom has no candidate");
    if (candidate.madeBy === judged.checkedBy)
      throw new Error("extractTopic: the writer judged its own atom");
    return {
      ...atom,
      ...(candidate.refinement && { refinement: candidate.refinement }),
      ...(atom.status === "fixed" && { beforeCorrection: candidate.statement }),
      kind: candidate.kind,
      quote: candidate.quote,
      passageId: candidate.passage.id,
      sourceDate: candidate.passage.sourceDate,
      notation: candidate.notation,
      madeBy: candidate.madeBy,
      checkedBy: judged.checkedBy,
      embedding: vectors[index] ?? [],
    };
  });
}

export async function extractTopic(
  brief: AtomBrief,
  topic: TopicInput,
  library: Library,
  meter: Metered,
  options: ExtractionOptions = {},
): Promise<TopicAtoms> {
  const packet = buildPacket(library, topic.evidence, topic.embedding);
  const outcome = {
    packet: packet.map((passage) => passage.id),
    atoms: [],
    refused: [],
    requests: [],
  };
  if (packet.length === 0) return { ...outcome, heldOut: "no passage reached its packet" };
  let extracted: Awaited<ReturnType<typeof extract>>;
  try {
    extracted = await extract(brief, topic, packet, meter, options);
  } catch (error) {
    const reason = heldOutReason(error, "Atom extractor");
    if (reason === null) throw error;
    return { ...outcome, heldOut: reason };
  }
  const requests = extracted.value.requests.map((request) => request.need);
  const byLabel = new Map(packet.map((passage) => [passage.label, passage]));
  const valid = await codeChecked(extracted, byLabel, topic, meter, options);
  const checked =
    options.precision === "fine"
      ? await refineAtoms(brief, topic, valid, meter, options.refineAll)
      : valid;
  const embed = topicEmbeddings(meter.embed);
  const { candidates, refused } = await withoutDuplicates(checked.passing, embed, options);
  const base = { ...outcome, refused: [...checked.refused, ...refused], requests };
  if (candidates.length === 0) return { ...base, heldOut: "no atom passed the code checks" };
  let judged: Awaited<ReturnType<typeof judgeAtoms>>;
  try {
    judged = await judgeAtoms(brief, topic, candidates, byLabel, meter, options);
  } catch (error) {
    const reason = heldOutReason(error, "Atom judge");
    if (reason === null) throw error;
    return { ...base, heldOut: `${reason}, so its atoms could not be checked` };
  }
  const reviewed = await checkedAtoms(judged, candidates, embed);
  const { atoms, refused: duplicates } =
    options.precision === "fine" ? distinctVerdicts(reviewed) : { atoms: reviewed, refused: [] };
  const taught = atoms.some((atom) => atom.status !== "dropped");
  return {
    ...base,
    refused: [...base.refused, ...(judged.refused ?? []), ...duplicates],
    atoms,
    heldOut: taught ? null : "the Atom judge kept no atom",
  };
}
