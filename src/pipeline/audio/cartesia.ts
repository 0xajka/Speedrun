import { providerUrl } from "../../../legal/hosts.ts";
import { providerErrorFrom } from "../tools/provider-error.ts";
import { sseData } from "./sse.ts";
import type { Take } from "./take-check.ts";
import type { VoiceProfile } from "./voice-profile.ts";

const CARTESIA_VERSION = "2026-03-01";
export const SAMPLE_RATE = 44100;

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface CartesiaTake extends Take {
  pcm: Uint8Array;
}

export function cartesiaBody(text: string, voice: VoiceProfile): Record<string, unknown> {
  return {
    model_id: voice.modelId,
    transcript: text,
    voice: { mode: "id", id: voice.voiceId },
    language: voice.language,
    output_format: { container: "raw", encoding: "pcm_s16le", sample_rate: SAMPLE_RATE },
    add_timestamps: true,
    normalization: "off",
    ...(voice.pronunciationDictId ? { pronunciation_dict_id: voice.pronunciationDictId } : {}),
    ...(voice.emotion ? { generation_config: { emotion: voice.emotion } } : {}),
  };
}

interface CartesiaEvent {
  type?: string;
  data?: string;
  word_timestamps?: { words: string[]; start: number[]; end: number[] };
}

export async function synthesize(
  text: string,
  voice: VoiceProfile,
  apiKey: string,
  fetchImpl: FetchLike = fetch,
  signal: AbortSignal = AbortSignal.timeout(240_000),
): Promise<CartesiaTake> {
  const response = await fetchImpl(providerUrl("cartesia", "/tts/sse"), {
    redirect: "error",
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "Cartesia-Version": CARTESIA_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(cartesiaBody(text, voice)),
    signal,
  });
  if (!response.ok || !response.body) {
    throw await providerErrorFrom("synthesize: Cartesia", response);
  }
  const chunks: Buffer[] = [];
  const take: CartesiaTake = {
    pcm: new Uint8Array(),
    words: [],
    starts: [],
    ends: [],
    durationSec: 0,
  };
  for await (const data of sseData(response.body)) {
    const event = JSON.parse(data) as CartesiaEvent;
    if (event.type === "chunk" && event.data) chunks.push(Buffer.from(event.data, "base64"));
    else if (event.type === "timestamps" && event.word_timestamps) {
      take.words.push(...event.word_timestamps.words);
      take.starts.push(...event.word_timestamps.start);
      take.ends.push(...event.word_timestamps.end);
    } else if (event.type === "error") {
      throw new Error(`synthesize: Cartesia stream error: ${data.slice(0, 300)}`);
    }
  }
  const pcm = Buffer.concat(chunks);
  take.pcm =
    pcm.byteLength === pcm.buffer.byteLength ? new Uint8Array(pcm.buffer) : new Uint8Array(pcm);
  take.durationSec = take.pcm.byteLength / 2 / SAMPLE_RATE;
  return take;
}

interface DictionaryEntry {
  text: string;
  pronunciation: string;
  caseSensitive: boolean;
}

export async function createPronunciationDict(
  name: string,
  items: readonly DictionaryEntry[],
  apiKey: string,
  fetchImpl: FetchLike = fetch,
  signal: AbortSignal = AbortSignal.timeout(60_000),
): Promise<string> {
  const response = await fetchImpl(providerUrl("cartesia", "/pronunciation-dicts/"), {
    redirect: "error",
    method: "POST",
    headers: {
      "X-API-Key": apiKey,
      "Cartesia-Version": CARTESIA_VERSION,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name,
      items: items.map((item) => ({
        text: item.text,
        pronunciation: item.pronunciation,
        case_sensitive: item.caseSensitive,
      })),
    }),
    signal,
  });
  if (!response.ok) throw await providerErrorFrom("createPronunciationDict: Cartesia", response);
  const made = (await response.json()) as { id?: unknown };
  if (typeof made.id !== "string" || made.id === "") {
    throw new Error("createPronunciationDict: Cartesia returned no dictionary id");
  }
  return made.id;
}
