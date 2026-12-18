import { compareLabels, type Library, type LibraryPassage, openPassages } from "./library.ts";
import { PromptBlock, prompt } from "./prompt.ts";

export const PACKET_WORD_BUDGET = 2500;
const PACKET_NEIGHBOURS = 4;

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let left = 0;
  let right = 0;
  for (let index = 0; index < a.length; index += 1) {
    const x = a[index] ?? 0;
    const y = b[index] ?? 0;
    dot += x * y;
    left += x * x;
    right += y * y;
  }
  return left === 0 || right === 0 ? 0 : dot / Math.sqrt(left * right);
}

const wordsIn = (text: string) => text.match(/\S+/g)?.length ?? 0;
const tierRank = (passage: LibraryPassage) => passage.tier ?? Number.MAX_SAFE_INTEGER;

interface Candidate {
  readonly passage: LibraryPassage;
  readonly evidence: boolean;
  readonly similarity: number;
}

export function buildPacket(
  library: Library,
  evidenceIds: readonly string[],
  topicVector: readonly number[],
): LibraryPassage[] {
  const open = openPassages(library);
  const evidence = new Set(evidenceIds);
  const similarity = (passage: LibraryPassage) =>
    passage.embedding === null ? 0 : cosine(topicVector, passage.embedding);
  const named = open
    .filter((passage) => evidence.has(passage.id))
    .map((passage) => ({ passage, evidence: true, similarity: similarity(passage) }));
  const neighbours = open
    .filter((passage) => !evidence.has(passage.id) && passage.embedding !== null)
    .map((passage) => ({ passage, evidence: false, similarity: similarity(passage) }))
    .sort((a, b) => b.similarity - a.similarity || compareLabels(a.passage.label, b.passage.label))
    .slice(0, PACKET_NEIGHBOURS);
  const ranked: Candidate[] = [...named, ...neighbours].sort(
    (a, b) =>
      tierRank(a.passage) - tierRank(b.passage) ||
      Number(b.evidence) - Number(a.evidence) ||
      b.similarity - a.similarity ||
      compareLabels(a.passage.label, b.passage.label),
  );
  const packet: LibraryPassage[] = [];
  let words = 0;
  for (const { passage } of ranked) {
    const size = wordsIn(passage.text);
    if (packet.length > 0 && words + size > PACKET_WORD_BUDGET) continue;
    packet.push(passage);
    words += size;
  }
  return packet;
}

export function passageBlock(passage: LibraryPassage) {
  const body = PromptBlock.source(passage.text);
  return prompt`Passage ${PromptBlock.reference(passage.label)} (trust tier ${passage.tier ?? prompt`unknown`}, source dated ${PromptBlock.date(passage.sourceDate)}):
${body}`;
}

export const passageBlocks = (passages: readonly LibraryPassage[]) =>
  PromptBlock.join(passages.map(passageBlock), "\n\n");
