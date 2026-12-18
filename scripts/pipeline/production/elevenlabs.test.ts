import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ffmpegPath, runFfmpeg } from "../../../src/pipeline/audio/process.ts";
import { readWordsFile } from "../../../src/pipeline/audio/words-file.ts";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { cell, facts } from "../../../src/pipeline/video/motion/fixtures.test-support.ts";
import { bindNarration } from "../../../src/pipeline/video/motion/timeline.ts";
import { indexTakes, restoreTakes } from "./takes.ts";

const STARTS = "character_start_times_seconds";
const ENDS = "character_end_times_seconds";
const AUDIO = "audio_base64";
const script = "Why?\nYes.";
const approved = { ...cell, screenedScriptSha256: sha256(script) };
const alignment = {
  characters: [...script],
  [STARTS]: [0, 0.1, 0.24, 0.4, 0.62, 0.92, 1.18, 1.3, 1.45],
  [ENDS]: [0.1, 0.24, 0.4, 0.62, 0.62, 1.18, 1.3, 1.45, 1.6],
};
const recording = {
  model: "eleven_multilingual_v2",
  voice: "speaker",
  settings: { speed: 0.97, stability: 0.5 },
  textSha256: sha256(script),
  alignment,
  [AUDIO]: Buffer.from("invalid audio").toString("base64"),
};

function fixture(data: unknown) {
  const dir = mkdtempDisposableSync(join(tmpdir(), "elevenlabs-"));
  const source = join(dir.path, "takes");
  const output = join(dir.path, "audio");
  const raw = join(source, `${cell.stem}.json`);
  mkdirSync(source);
  writeFileSync(raw, JSON.stringify(data));
  onTestFinished(() => dir.remove());
  return { source, output, raw };
}

it.each([
  ["missing alignment", { alignment: undefined }, /alignment/],
  ["missing starts", { alignment: { ...alignment, [STARTS]: undefined } }, /character_start/],
  ["missing end", { alignment: { ...alignment, [ENDS]: [0.1] } }, /timing counts/],
  ["non-numeric starts", { alignment: { ...alignment, [STARTS]: ["0"] } }, /character_start/],
  ["negative end", { alignment: { ...alignment, [ENDS]: [-1] } }, /character_end/],
  [
    "overlap",
    { alignment: { ...alignment, [STARTS]: alignment[STARTS].map(() => 0) } },
    /timing at character/,
  ],
  [
    "invalid character",
    { alignment: { ...alignment, characters: ["Why?", "Yes."] } },
    /characters/,
  ],
  ["wrong text", { alignment: { ...alignment, characters: [..."Who?\nYes."] } }, /script/],
  ["wrong hash", { textSha256: sha256("Who?\nYes.") }, /script/],
  ["invalid base64", { [AUDIO]: "not base64!" }, /audio_base64/],
] as const)("rejects %s before publishing a take", (_, change, reason) => {
  const files = fixture({ ...recording, ...change });
  expect(() => restoreTakes([approved], files.output, files.source, null)).toThrow(reason);
  expect(readdirSync(files.output)).toEqual([]);
});

it("requires a matching screened script even if the export agrees with itself", () => {
  const files = fixture(recording);
  const other = { ...cell, screenedScriptSha256: sha256("Who?\nYes.") };
  for (const selected of [cell, other])
    expect(() => restoreTakes([selected], files.output, files.source, null)).toThrow(/script/);
});

it("refuses linked provider data and unsafe stems", () => {
  const files = fixture(recording);
  symlinkSync(files.raw, join(files.source, "linked.json"));
  const restore = (stem: string) =>
    restoreTakes([{ ...approved, stem }], files.output, files.source, null);
  expect(() => restore("linked")).toThrow(/linked\.json: .*audio/);
  expect(() => restore("../linked")).toThrow(/stem/);
});

it("keeps native takes authoritative and refuses to mix incomplete pairs with exports", () => {
  const files = fixture(recording);
  const name = `${cell.stem}.mp3`;
  writeFileSync(join(files.source, name), "studio take");
  const restore = () => restoreTakes([approved], files.output, files.source, null);
  expect(restore).toThrow(/audio/);
  writeFileSync(join(files.source, `${cell.stem}.words.json`), "[]");
  expect(restore()).toBe(files.source);
  expect(readFileSync(join(files.output, name), "utf8")).toBe("studio take");
});

it("does not substitute an export when a saved replay lacks native takes", () => {
  const files = fixture(recording);
  const archive = join(files.source, "audio");
  mkdirSync(archive);
  writeFileSync(join(archive, "voice.json"), "{}");
  writeFileSync(join(archive, `${cell.stem}.json`), JSON.stringify(recording));
  expect(() => restoreTakes([approved], files.output, null, files.source)).toThrow(
    /missing audio or timing/,
  );
});

const encoders = spawnSync(ffmpegPath(), ["-hide_banner", "-encoders"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "ignore"],
});

async function audio(duration: number, pause = false, frequency = 440) {
  return runFfmpeg([
    ...["-f", "lavfi", "-i", `sine=frequency=${frequency}:duration=${duration}`],
    ...(pause ? ["-af", "volume=0:enable='between(t,0.5,1)'"] : []),
    ...["-c:a", "libmp3lame", "-f", "mp3", "pipe:1"],
  ]);
}

describe.runIf(encoders.status === 0 && encoders.stdout.includes("libmp3lame"))(
  "ElevenLabs MP3 import",
  () => {
    afterEach(() => vi.unstubAllGlobals());

    it("accepts native timestamp responses without inventing a speaker or weakening the script check", async () => {
      const raw = (await audio(1.8, true)).toString("base64");
      const files = fixture({ [AUDIO]: raw, alignment });
      const other = { ...approved, screenedScriptSha256: sha256("Wrong script") };
      expect(() => restoreTakes([other], files.output, files.source, null)).toThrow(/script/);
      restoreTakes([approved], files.output, files.source, null);
      const take = readWordsFile(join(files.output, `${cell.stem}.words.json`));
      expect(take).toMatchObject({
        provider: "elevenlabs",
        model: "unknown",
        voice: "unknown",
        sha: sha256(raw),
      });
    });

    it("preserves MP3 bytes, aligns a question to silence and replays the native archive offline", async () => {
      const request = vi.fn(() => {
        throw new Error("unexpected network request");
      });
      vi.stubGlobal("fetch", request);
      const mp3 = await audio(1.8, true);
      const files = fixture({ ...recording, [AUDIO]: mp3.toString("base64") });
      const { source, output } = files;
      const from = restoreTakes([approved], output, source, null);
      expect(from).toBe(source);
      expect(readFileSync(join(output, `${cell.stem}.mp3`))).toEqual(mp3);
      const timings = readWordsFile(join(output, `${cell.stem}.words.json`));
      expect(timings).toMatchObject({
        id: cell.stem,
        provider: "elevenlabs",
        model: recording.model,
        voice: recording.voice,
        sha: sha256(JSON.stringify([recording.model, recording.voice, recording.settings, script])),
        words: [
          { w: "Why?", ps: 0, pe: 0.62 },
          { w: "Yes.", ps: 0.92, pe: 1.6 },
        ],
      });
      expect(timings.words[0]?.e).toBeCloseTo(0.54, 1);
      expect(timings.words[1]?.s).toBeCloseTo(1.04, 1);
      const narration = bindNarration(approved, script, facts, timings);
      const replay = join(source, "recordings");
      const archive = join(replay, "audio");
      const manifest = await indexTakes([narration], output, from, archive);
      const restored = join(source, "restored");
      const prior = restoreTakes([approved], restored, null, replay);
      expect(prior).toBe(archive);
      expect(await indexTakes([narration], restored, prior, null)).toEqual(manifest);
      expect(request).not.toHaveBeenCalled();
    });

    it.each([
      ["undecodable", () => Buffer.from("invalid audio"), /cannot decode MP3/],
      ["truncated", () => audio(0.2), /truncated/],
      ["silent", () => audio(1.8, false, 0), /silent MP3/],
      ["no gap after question", () => audio(1.8), /silence/],
    ] as const)("rejects %s audio", async (_, makeAudio, message) => {
      const mp3 = await makeAudio();
      const files = fixture({ ...recording, [AUDIO]: mp3.toString("base64") });
      expect(() => restoreTakes([approved], files.output, files.source, null)).toThrow(message);
      expect(readdirSync(files.output)).toEqual([]);
    });
  },
);
