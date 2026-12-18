import { lstatSync, mkdirSync, mkdtempDisposableSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { postElevenLabsSpeech } from "../../../src/framework/safe-fetch.ts";
import {
  checkVoiceBudget,
  ELEVENLABS_MODEL as MODEL,
  recordSpeech,
} from "../../../src/pipeline/audio/elevenlabs.ts";
import { unitCostEvent } from "../../../src/pipeline/cost/cost-event.ts";
import { writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import type { ToolLayer } from "../../../src/pipeline/tools/layer.ts";
import { checkCell } from "../../../src/pipeline/video/motion/narration.ts";
import { importElevenLabsTake } from "./elevenlabs.ts";
import type { ApprovedScripts } from "./scripts.ts";
import type { Attempt } from "./workspace.ts";

const profile = z.strictObject({
  apiKey: z.string().trim().min(1),
  voiceId: z
    .string()
    .regex(/^[a-zA-Z0-9]{10,64}$/u)
    .optional(),
  maxCharacters: z.int().nonnegative().optional(),
});

export function elevenLabsProfile(path = join(homedir(), ".config", "lea", "elevenlabs.json")) {
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (!file) return null;
  if (!file.isFile() || file.size > 16_384) throw new Error("Invalid ElevenLabs profile file");
  try {
    return profile.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    throw new Error("Invalid ElevenLabs profile. Check apiKey, voiceId and maxCharacters.");
  }
}

interface VoiceJob {
  layer: ToolLayer;
  run: Attempt;
  scripts: ApprovedScripts;
  audioDir: string;
  language: "en" | "es";
  shortClips: boolean;
  profile: z.infer<typeof profile>;
}

export async function elevenLabsVoice(job: VoiceJob) {
  const { layer, run, scripts, audioDir, language, shortClips, profile } = job;
  const lines = scripts.transcripts.map(({ cell, text }) => {
    checkCell(cell);
    return {
      cell,
      text,
      digest: cell.screenedScriptSha256,
      language,
      shortClips,
      voice: profile.voiceId,
    };
  });
  const characters = checkVoiceBudget(lines, profile.maxCharacters?.toString());
  const call = {
    agent: null,
    stage: "5",
    service: "voice",
    model: `elevenlabs/${MODEL}`,
    unit: "character",
    singleAttempt: true,
  } as const;
  mkdirSync(audioDir, { recursive: true });
  const temp = mkdtempDisposableSync(join(audioDir, ".voice-"));
  const results = [];
  try {
    for (const line of lines) {
      const value = await layer.call(
        call,
        async () => ({
          value: await recordSpeech(line, profile.apiKey, postElevenLabsSpeech),
          bill: (requestId, at) =>
            unitCostEvent({
              ...call,
              driver: layer.driver,
              requestId,
              at,
              quantity: line.text.length,
            }),
        }),
        run.record,
      );
      const path = join(temp.path, "take.json");
      writeJsonAtomic(path, value);
      importElevenLabsTake(line.cell, path, join(audioDir, line.cell.stem));
      results.push({
        stem: line.cell.stem,
        credits: value.credits,
        voice: value.voice,
        settings: value.settings,
      });
    }
  } finally {
    temp.remove();
  }
  run.output.write("07-voice.json", { provider: "elevenlabs", model: MODEL, characters, results });
}
