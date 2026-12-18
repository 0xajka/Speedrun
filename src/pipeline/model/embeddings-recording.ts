import { z } from "zod";
import { sha256 } from "../run/inputs-hash.ts";
import type { MeteredEmbedder } from "../tools/services.ts";

export type EmbeddingRecording = ReadonlyMap<string, readonly number[]>;

const file = z.object({
  format: z.literal("embeddings-v1"),
  vectors: z.record(z.string().regex(/^[0-9a-f]{64}$/), z.base64()),
});

class EmbeddingRecordingMissError extends Error {
  readonly retryable = false;

  constructor(missing: number) {
    super(`recorded embeddings: ${missing} text(s) have no saved vector`);
    this.name = "EmbeddingRecordingMissError";
  }
}

const encode = (vector: readonly number[]) =>
  Buffer.from(Float32Array.from(vector).buffer).toString("base64");

function decode(text: string): number[] {
  const bytes = Buffer.from(text, "base64");
  return [...new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)];
}

export function parseEmbeddingRecording(text: string): EmbeddingRecording {
  const { vectors } = file.parse(JSON.parse(text));
  return new Map(Object.entries(vectors).map(([key, value]) => [key, decode(value)]));
}

export function serializeEmbeddingRecording(recording: EmbeddingRecording): string {
  const keys = [...recording.keys()].sort();
  const vectors = Object.fromEntries(keys.map((key) => [key, encode(recording.get(key) ?? [])]));
  return `${JSON.stringify({ format: "embeddings-v1", vectors }, null, 2)}\n`;
}

export function savedEmbeddingsFirst(
  saved: EmbeddingRecording,
  live: MeteredEmbedder | null,
  onReplay: () => void = () => {},
): MeteredEmbedder {
  return async (texts) => {
    const found = texts.map((text) => saved.get(sha256(text)));
    const missing = found.filter((vector) => vector === undefined).length;
    if (missing === 0) {
      if (texts.length > 0) onReplay();
      return { vectors: found.flatMap((vector) => (vector ? [[...vector]] : [])), inputTokens: 0 };
    }
    if (live === null) throw new EmbeddingRecordingMissError(missing);
    return live(texts);
  };
}

export function captureEmbeddings(inner: MeteredEmbedder) {
  const vectors = new Map<string, readonly number[]>();
  const embedder: MeteredEmbedder = async (texts) => {
    const made = await inner(texts);
    texts.forEach((text, at) => {
      const vector = made.vectors[at];
      if (vector !== undefined) vectors.set(sha256(text), vector);
    });
    return made;
  };
  return { embedder, recording: (): EmbeddingRecording => new Map(vectors) };
}
