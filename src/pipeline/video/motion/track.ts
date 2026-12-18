import { type FileHandle, open } from "node:fs/promises";
import { join, resolve } from "node:path";
import { runFfmpeg } from "../../audio/process.ts";
import { runPool } from "../../run/pool.ts";
import { checkCell } from "./narration.ts";
import type { Narration, Timeline } from "./timeline.ts";

export const AUDIO_HZ = 48000;
const BYTES_PER_SAMPLE = 2;
const MAX_DRIFT_SECONDS = 0.12;
const MAX_TAKE_SECONDS = 1800;

export function byteOffset(seconds: number) {
  return Math.round(seconds * AUDIO_HZ) * BYTES_PER_SAMPLE;
}

async function decodeTake(path: string, duration: number): Promise<Buffer> {
  return runFfmpeg([
    "-nostdin",
    "-protocol_whitelist",
    "file",
    "-f",
    "mp3",
    "-i",
    resolve(path),
    "-t",
    String(duration + MAX_DRIFT_SECONDS * 2),
    "-f",
    "s16le",
    "-ar",
    String(AUDIO_HZ),
    "-ac",
    "1",
    "pipe:1",
  ]);
}

interface TrackInput {
  readonly path: string;
  readonly narrations: readonly Narration[];
  readonly audioDir: string;
  readonly timeline: Timeline;
  readonly concurrency: number;
}

function checkedSamples(samples: Buffer, expected: number, id: string) {
  const measured = samples.length / (AUDIO_HZ * BYTES_PER_SAMPLE);
  if (
    !samples.length ||
    samples.length % BYTES_PER_SAMPLE ||
    Math.abs(expected - measured) > MAX_DRIFT_SECONDS
  ) {
    throw new Error(
      `voiceTrack: ${id} has ${measured.toFixed(3)} seconds of audio for ${expected} seconds of timings`,
    );
  }
  return samples.subarray(0, byteOffset(expected));
}

function softenCut(samples: Buffer, cut: number) {
  const ramp = byteOffset(0.004);
  for (let i = 0; i < ramp; i += BYTES_PER_SAMPLE) {
    for (const offset of [cut + i, cut - i - BYTES_PER_SAMPLE]) {
      if (offset >= 0 && offset + BYTES_PER_SAMPLE <= samples.length)
        samples.writeInt16LE(Math.round((samples.readInt16LE(offset) * i) / ramp), offset);
    }
  }
}

async function writeSamples(track: FileHandle, samples: Buffer, position: number) {
  for (let written = 0; written < samples.length; ) {
    const { bytesWritten } = await track.write(
      samples,
      written,
      samples.length - written,
      position + written,
    );
    if (bytesWritten === 0) throw new Error("voiceTrack: incomplete audio write");
    written += bytesWritten;
  }
}

async function placeSamples(track: FileHandle, samples: Buffer, start: number, n: Narration) {
  let from = 0;
  let delay = 0;
  for (const pause of n.pauses ?? []) {
    const cut = byteOffset(pause.at);
    if (cut <= from || cut >= samples.length)
      throw new Error(`voiceTrack: invalid pause in ${n.cell.id}`);
    softenCut(samples, cut);
    await writeSamples(track, samples.subarray(from, cut), byteOffset(start + delay) + from);
    from = cut;
    delay += pause.seconds;
  }
  await writeSamples(track, samples.subarray(from), byteOffset(start + delay) + from);
}

export async function voiceTrack(input: TrackInput, decode: typeof decodeTake = decodeTake) {
  const { path, narrations, audioDir, timeline, concurrency } = input;
  const track = await open(path, "wx+");
  try {
    await track.truncate(byteOffset(timeline.duration));
    await runPool(narrations, Math.min(concurrency, 2), async (n, i) => {
      checkCell(n.cell);
      const start = timeline.narrationStarts[i];
      if (
        start === undefined ||
        !Number.isFinite(start) ||
        start < 0 ||
        start + n.duration > timeline.duration
      )
        throw new Error(`voiceTrack: missing or invalid offset for ${n.cell.id}`);
      if (n.duration > MAX_TAKE_SECONDS)
        throw new Error(`voiceTrack: split ${n.cell.id} into shorter takes`);
      const expected = n.duration - (n.pauses ?? []).reduce((sum, p) => sum + p.seconds, 0);
      const audio = await decode(join(audioDir, `${n.cell.stem}.mp3`), expected);
      const samples = checkedSamples(audio, expected, n.cell.id);
      await placeSamples(track, samples, start, n);
    });
  } finally {
    await track.close();
  }
}
