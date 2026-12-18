import { type CartesiaTake, SAMPLE_RATE } from "./cartesia.ts";
import { spreadOnsets } from "./take-check.ts";

function speechEnd(samples: Int16Array, start: number, limit: number) {
  const first = Math.floor(start * SAMPLE_RATE);
  let frame = Math.floor(limit * SAMPLE_RATE);
  while (frame > first && samples[frame - 1] === 0) frame--;
  return frame > first ? frame / SAMPLE_RATE : limit;
}

export function takeFromOnsets(
  words: readonly string[],
  onsets: readonly (number | undefined)[],
  pcm: Int16Array,
): CartesiaTake {
  const durationSec = pcm.length / SAMPLE_RATE;
  let previous = 0;
  const raw = words.map((_, i) => {
    previous = onsets[i] ?? previous;
    return previous;
  });
  const { starts } = spreadOnsets(raw, [...raw.slice(1), durationSec], words);
  const ends = starts.map((start, i) => speechEnd(pcm, start, starts[i + 1] ?? durationSec));
  return {
    words: [...words],
    starts,
    ends,
    durationSec,
    pcm: new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
  };
}
