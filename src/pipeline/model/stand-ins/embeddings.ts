import { createHash } from "node:crypto";

export const EMBEDDING_DIMENSIONS = 1536;

export type Embedder = (texts: readonly string[]) => Promise<number[][]>;

const WORD = /[\p{L}\p{N}']+/gu;

function embedOne(text: string): number[] {
  if (text.trim().length === 0) throw new Error("standInEmbedder: cannot embed empty text");
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const normalized = text.trim().normalize("NFC").toLowerCase().replace(/\s+/g, " ");
  for (const word of normalized.match(WORD) ?? []) {
    const digest = createHash("sha256").update(word).digest();
    const slot = digest.readUInt32BE(0) % EMBEDDING_DIMENSIONS;
    vector[slot] = (vector[slot] ?? 0) + (digest.readUInt8(4) % 2 === 0 ? 1 : -1);
  }
  const phrase = createHash("sha256").update(normalized).digest();
  const phraseSlot = phrase.readUInt32BE(0) % EMBEDDING_DIMENSIONS;
  vector[phraseSlot] = (vector[phraseSlot] ?? 0) + (phrase.readUInt8(4) % 2 === 0 ? 0.1 : -0.1);
  const length = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return vector.map((value) => value / length);
}

export const standInEmbedder: Embedder = async (texts) => texts.map(embedOne);
