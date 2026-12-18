import { describe, expect, it } from "vitest";
import { SAMPLE_RATE } from "../../audio/cartesia.ts";
import { rejectTake, scriptTokens } from "../../audio/take-check.ts";
import { standInVoice } from "./voice.ts";

const SCRIPT = "The bike chain turns the wheel.\n\nA smaller sprocket turns faster.";

describe("standInVoice", () => {
  it("makes a take the voice step accepts, one timed word per script word", async () => {
    const take = await standInVoice(SCRIPT);
    expect(rejectTake(take, scriptTokens(SCRIPT))).toBeNull();
    expect(take.words).toEqual(scriptTokens(SCRIPT));
    expect(take.pcm.byteLength).toBe(Math.ceil(take.durationSec * SAMPLE_RATE) * 2);
  });

  it("keeps sentence pauses silent and joins words inside a phrase", async () => {
    const take = await standInVoice("One. Two three.");
    const samples = new Int16Array(take.pcm.buffer);
    const loudest = (fromSec: number, toSec: number) =>
      Math.max(
        ...samples
          .subarray(Math.floor(fromSec * SAMPLE_RATE), Math.floor(toSec * SAMPLE_RATE))
          .map(Math.abs),
      );
    const [firstEnd, secondStart] = [take.ends[0] ?? 0, take.starts[1] ?? 0];
    expect(loudest(take.starts[0] ?? 0, firstEnd)).toBeGreaterThan(1000);
    expect(loudest(firstEnd + 0.001, secondStart - 0.001)).toBe(0);
    expect(secondStart - firstEnd).toBeGreaterThan(0.2);
    expect((take.starts[2] ?? 0) - (take.ends[1] ?? 0)).toBeLessThan(0.05);
  });

  it("aligns numbers, contractions and silent punctuation across Unicode paragraphs", async () => {
    const text = "💡 Keep 42 in mind.\n\nDon’t say it yet — add 3.";
    const take = await standInVoice(text);
    expect(take.words).toEqual(scriptTokens(text));
    expect(rejectTake(take, scriptTokens(text))).toBeNull();
    const start = (word: string) => take.starts[take.words.indexOf(word)] ?? -1;
    expect(start("Keep")).toBeGreaterThan(0.4);
    expect(start("in") - start("42")).toBeGreaterThan(0.5);
    expect(start("Don’t") - start("mind.")).toBeGreaterThan(0.8);
    expect(start("—")).toBeGreaterThan(start("yet"));
    expect(start("add")).toBeGreaterThan(start("—"));
    for (const [i, end] of take.ends.entries()) {
      expect(end).toBeGreaterThan(take.starts[i] ?? 0);
      expect(end).toBeLessThanOrEqual(take.starts[i + 1] ?? take.durationSec);
    }
  });

  it("refuses an empty script", async () => {
    await expect(standInVoice("  ")).rejects.toThrow(/nothing to say/);
  });
});

it("speaks different words even when the token lengths match", async () => {
  const first = await standInVoice("She can run.");
  const second = await standInVoice("You see red.");
  expect(Buffer.from(first.pcm).equals(second.pcm)).toBe(false);
}, 30_000);
