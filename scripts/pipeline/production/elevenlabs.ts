import { spawnSync } from "node:child_process";
import { lstatSync, mkdtempDisposableSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { z } from "zod";
import { ffmpegPath } from "../../../src/pipeline/audio/process.ts";
import {
  ENVELOPE_RATE,
  findSilences,
  rmsEnvelope,
  type Silence,
} from "../../../src/pipeline/audio/silences.ts";
import { rejectTake, scriptTokens } from "../../../src/pipeline/audio/take-check.ts";
import { round3, type WordTiming, writeWordsFile } from "../../../src/pipeline/audio/words-file.ts";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import type { ScriptCell } from "../../../src/pipeline/run/scripts/script-cell.ts";

const STARTS = "character_start_times_seconds";
const ENDS = "character_end_times_seconds";
const AUDIO = "audio_base64";
const MAX_DRIFT_SEC = 0.22;
const MAX_TAKE_SECONDS = 1800;
const MAX_RECORDING_BYTES = 64 * 1024 * 1024;
const times = z.array(z.number().nonnegative());
const alignment = z.object({
  characters: z.array(z.string().regex(/^.$/su)).min(1),
  [STARTS]: times,
  [ENDS]: times,
});
const recording = z.object({
  model: z.string().trim().min(1).max(128).optional(),
  voice: z.string().trim().min(1).max(128).optional(),
  settings: z.record(z.string(), z.union([z.number(), z.boolean()])).optional(),
  textSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/u)
    .optional(),
  [AUDIO]: z.base64().min(1),
  alignment,
});

function readRecording(path: string, cell: ScriptCell) {
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (!file?.isFile() || !file.size || file.size > MAX_RECORDING_BYTES)
    throw new Error("missing or invalid audio export");
  const result = recording.safeParse(readJsonFile(path));
  if (!result.success) {
    const field = result.error.issues[0]?.path.join(".");
    throw new Error(`invalid ${field || "recording"}`);
  }
  const take = result.data;
  const script = take.alignment.characters.join("");
  const digest = sha256(script);
  if (cell.screenedScriptSha256 !== digest || (take.textSha256 && take.textSha256 !== digest))
    throw new Error("text differs from the screened script");
  return { take, script };
}

function timedWords(input: z.infer<typeof alignment>): WordTiming[] {
  const { characters, [STARTS]: starts, [ENDS]: ends } = input;
  if (starts.length !== characters.length || ends.length !== characters.length)
    throw new Error("mismatched character and timing counts");
  const words: WordTiming[] = [];
  let word: WordTiming | undefined;
  let previous = 0;
  for (const [i, char] of characters.entries()) {
    const s = starts[i];
    const e = ends[i];
    if (s === undefined || e === undefined || s < previous || e < s)
      throw new Error(`invalid timing at character ${i}`);
    previous = e;
    if (/\s/u.test(char)) word = undefined;
    else if (word) {
      word.w += char;
      word.e = e;
    } else {
      word = { w: char, s, e };
      words.push(word);
    }
  }
  return words;
}

function decodeMp3(path: string) {
  const { error, status, stdout } = spawnSync(
    ffmpegPath(),
    [
      ...["-nostdin", "-loglevel", "error", "-xerror"],
      ...["-protocol_whitelist", "file", "-f", "mp3", "-i", resolve(path)],
      ...["-f", "s16le", "-ac", "1", "-ar", String(ENVELOPE_RATE), "pipe:1"],
    ],
    {
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: MAX_TAKE_SECONDS * ENVELOPE_RATE * Int16Array.BYTES_PER_ELEMENT,
    },
  );
  if (error || status !== 0 || !stdout.length)
    throw new Error(`cannot decode MP3 with ffmpeg${error ? `: ${error.message}` : ""}`);
  const samples = new Int16Array(stdout.buffer, stdout.byteOffset, stdout.length / 2);
  if (!samples.some((sample) => sample !== 0)) throw new Error("silent MP3");
  return samples;
}

function pinPauses(
  original: readonly WordTiming[],
  silences: readonly Silence[],
  duration: number,
) {
  const words = original.map(({ w, s: ps, e: pe }) => ({
    w,
    s: round3(ps),
    e: round3(Math.min(pe, duration)),
    ps,
    pe,
  }));
  for (const [i, word] of words.entries()) {
    const previous = words[i - 1];
    if (previous && !/[?.!]$/u.test(previous.w)) continue;
    const gap = silences.find(
      ([s, e]) =>
        Math.abs(e - word.ps) < MAX_DRIFT_SEC &&
        (!previous || Math.abs(s - previous.pe) < MAX_DRIFT_SEC),
    );
    if (!gap && previous?.w.endsWith("?")) throw new Error("no measured silence after a question");
    if (!gap) continue;
    word.s = round3(gap[1]);
    if (previous) previous.e = round3(gap[0]);
  }
  if (words.some(({ s, e }, i) => s >= e || s < (words[i - 1]?.e ?? 0)))
    throw new Error("invalid word timing");
  return words;
}

export function importElevenLabsTake(cell: ScriptCell, path: string, base: string) {
  const temp = mkdtempDisposableSync(join(dirname(base), ".elevenlabs-"));
  try {
    const { take, script } = readRecording(path, cell);
    const original = timedWords(take.alignment);
    const audio = join(temp.path, "take.mp3");
    writeFileSync(audio, Buffer.from(take[AUDIO], "base64"));
    const samples = decodeMp3(audio);
    const duration = samples.length / ENVELOPE_RATE;
    const rejection = rejectTake(
      {
        words: original.map((word) => word.w),
        starts: original.map((word) => word.s),
        ends: original.map((word) => word.e),
        durationSec: duration,
      },
      scriptTokens(script),
    );
    if (rejection) throw new Error(rejection);
    const words = pinPauses(original, findSilences(rmsEnvelope(samples)), duration);
    const { model, voice, settings } = take;
    renameSync(audio, `${base}.mp3`);
    writeWordsFile(`${base}.words.json`, {
      id: cell.stem,
      sha:
        model && voice && settings
          ? sha256(JSON.stringify([model, voice, settings, script]))
          : sha256(take[AUDIO]),
      model: model ?? "unknown",
      voice: voice ?? "unknown",
      provider: "elevenlabs",
      emotion: "",
      duration: round3(duration),
      attempts: 1,
      words,
    });
  } catch (cause) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`voice: ElevenLabs ${cell.stem}.json: ${reason}`, { cause });
  } finally {
    temp.remove();
  }
}
