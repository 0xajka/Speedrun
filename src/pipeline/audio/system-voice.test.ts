import { describe, expect, it } from "vitest";
import { SAMPLE_RATE } from "./cartesia.ts";
import {
  estimateOnsets,
  parseMarks,
  type SystemVoiceDeps,
  systemVoice,
  systemVoiceProfile,
  wavSamples,
  windowsOnsets,
  wordAtPosition,
} from "./system-voice.ts";
import { rejectTake, scriptTokens } from "./take-check.ts";

function wav(samples: Int16Array, rate: number, channels = 1): Uint8Array {
  const data = samples.length * 2;
  const bytes = new Uint8Array(44 + data);
  const view = new DataView(bytes.buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < 4; i++) bytes[at + i] = value.charCodeAt(i);
  };
  text(0, "RIFF");
  view.setUint32(4, 36 + data, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2 * channels, true);
  view.setUint16(32, 2 * channels, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, data, true);
  samples.forEach((sample, i) => {
    view.setInt16(44 + i * 2, sample, true);
  });
  return bytes;
}

const chosen = (name: string) => Object.fromEntries([["SYSTEM_VOICE", name]]);

const tone = (seconds: number, rate = SAMPLE_RATE) =>
  Int16Array.from({ length: Math.round(seconds * rate) }, (_, i) => (i % 2 ? 4000 : -4000));

describe("systemVoiceProfile", () => {
  it("names the platform and the chosen voice", () => {
    expect(systemVoiceProfile({}, "win32")).toMatchObject({
      provider: "system",
      modelId: "system-win32",
      voiceId: "default",
    });
    expect(systemVoiceProfile(chosen(" Microsoft Zira Desktop "), "win32").voiceId).toBe(
      "Microsoft Zira Desktop",
    );
  });
});

describe("wavSamples", () => {
  it("reads 16-bit PCM and resamples it to the narration rate", () => {
    expect(wavSamples(wav(Int16Array.of(1, 2, 3), SAMPLE_RATE))).toEqual(Int16Array.of(1, 2, 3));
    expect(wavSamples(wav(Int16Array.of(5, 6), SAMPLE_RATE / 2))).toEqual(
      Int16Array.of(5, 5, 6, 6),
    );
    expect(wavSamples(wav(Int16Array.of(7, 8, 9, 10), SAMPLE_RATE, 2))).toEqual(
      Int16Array.of(7, 9),
    );
  });

  it("rejects files that are not WAV audio", () => {
    expect(() => wavSamples(new Uint8Array(20))).toThrow(/WAV/);
  });
});

describe("word timings", () => {
  it("maps reported character positions to word onsets", () => {
    expect(wordAtPosition("Hi  there")).toEqual([0, 0, -1, -1, 1, 1, 1, 1, 1]);
    expect(parseMarks("Hi  there you", "0,0.1\r\n4,0.5\n4,0.7\nbad\n10,1.25")).toEqual([
      0.1, 0.5, 1.25,
    ]);
  });

  it("rescales Windows marks to the written audio", () => {
    // Marks and timings measured from Microsoft David on Windows for
    // "One two three four five six seven eight nine ten." (speech from 0.12 s to 2.83 s of 3.64 s).
    const reported = [0.274, 0.949, 1.459, 2.217, 2.934, 3.857, 4.684, 5.607, 6.172, 6.902];
    const onsets = windowsOnsets(reported, 3.64);
    expect(onsets[0]).toBeCloseTo(0.1, 2);
    expect(onsets.at(-1)).toBeCloseTo(2.5, 2);
    // "Check" in "Each dot stands for one tiny atom. Check all six." starts at 3.08 s.
    expect(windowsOnsets([8.4185], 4.82)[0]).toBeCloseTo(3.05, 2);
  });

  it("keeps Windows marks inside the take when a voice reports differently", () => {
    const onsets = windowsOnsets([1, 5, undefined, 10], 4);
    expect(Math.max(...onsets.filter((s) => s !== undefined))).toBeLessThan(4);
  });

  it("spreads estimated onsets across the voiced span", () => {
    const pcm = new Int16Array(SAMPLE_RATE * 2);
    pcm.set(tone(1), SAMPLE_RATE / 2);
    const onsets = estimateOnsets(["one", "two"], pcm);
    expect(onsets[0]).toBeCloseTo(0.5, 2);
    expect(onsets[1]).toBeCloseTo(1, 2);
  });
});

describe("systemVoice", () => {
  const text = "The atom is gold.";
  const deps = (platform: NodeJS.Platform, output: string, runs: string[][]): SystemVoiceDeps => ({
    platform,
    run: async (command, args) => {
      runs.push([command, ...args]);
      return Buffer.from(output);
    },
    readFile: () => wav(tone(1.5, 22050), 22050),
    fallback: async () => {
      throw new Error("fallback");
    },
  });

  it("uses Windows speech with its word timings", async () => {
    const runs: string[][] = [];
    const voice = systemVoiceProfile(chosen("Microsoft Zira Desktop"), "win32");
    const take = await systemVoice(
      text,
      voice,
      deps("win32", "0,0.1378125\n4,0.826875\n9,1.65375\n12,2.205", runs),
    );
    expect(runs[0]?.[0]).toBe("powershell.exe");
    expect(runs[0]?.at(-1)).toBe("Microsoft Zira Desktop");
    [0.05, 0.3, 0.6, 0.8].forEach((start, i) => {
      expect(take.starts[i]).toBeCloseTo(start, 6);
    });
    expect(take.durationSec).toBeCloseTo(1.5, 3);
    expect(rejectTake(take, scriptTokens(text))).toBeNull();
  });

  it("uses say on macOS with estimated timings", async () => {
    const runs: string[][] = [];
    const take = await systemVoice(
      text,
      systemVoiceProfile({}, "darwin"),
      deps("darwin", "", runs),
    );
    expect(runs[0]?.[0]).toBe("say");
    expect(runs[0]).not.toContain("-v");
    expect(rejectTake(take, scriptTokens(text))).toBeNull();
  });

  it("falls back to the bundled voice elsewhere", async () => {
    await expect(
      systemVoice(text, systemVoiceProfile({}, "linux"), deps("linux", "", [])),
    ).rejects.toThrow("fallback");
  });

  it("fails when Windows reports no timings", async () => {
    await expect(
      systemVoice(text, systemVoiceProfile({}, "win32"), deps("win32", "", [])),
    ).rejects.toThrow(/timings/);
  });
});
