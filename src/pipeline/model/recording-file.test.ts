import { describe, expect, it } from "vitest";
import { parseRecording, serializeRecording } from "./recording-file.ts";

const key = "a".repeat(64);
const answer = {
  text: "ok",
  stopReason: "end_turn",
  model: "m",
  usage: { inputTokens: 1, outputTokens: 2, cacheReadTokens: 3, cacheWriteTokens: 4 },
};

describe("recording file", () => {
  it("reads back exactly what it wrote", () => {
    const recording = new Map([
      [key, [answer, { ...answer, text: "second" }]],
      ["b".repeat(64), [answer]],
    ]);
    expect(parseRecording(serializeRecording(recording))).toEqual(recording);
  });

  it("names the entry that is not a saved answer", () => {
    const file = (answers: unknown) => JSON.stringify({ answers });
    expect(() => parseRecording(file({ "not-a-hash": [answer] }))).toThrow(/not-a-hash/);
    expect(() => parseRecording(file({ [key]: [] }))).toThrow(/no answers/);
    expect(() => parseRecording(file({ [key]: [{ ...answer, text: 1 }] }))).toThrow(/text/);
    const negative = { ...answer, usage: { ...answer.usage, outputTokens: -1 } };
    expect(() => parseRecording(file({ [key]: [negative] }))).toThrow(/outputTokens/);
    expect(() => parseRecording("[]")).toThrow(/file/);
  });
});
