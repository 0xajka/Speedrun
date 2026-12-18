import { describe, expect, it } from "vitest";
import { findSilences, rmsEnvelope } from "./silences.ts";

function signal(segments: Array<[seconds: number, amplitude: number]>): Int16Array {
  const total = segments.reduce((sum, [sec]) => sum + Math.round(sec * 16000), 0);
  const out = new Int16Array(total);
  let at = 0;
  for (const [sec, amplitude] of segments) {
    const count = Math.round(sec * 16000);
    for (let i = 0; i < count; i += 1) out[at + i] = i % 2 === 0 ? amplitude : -amplitude;
    at += count;
  }
  return out;
}

describe("rmsEnvelope", () => {
  it("computes one RMS value per 5 ms hop over a 10 ms window", () => {
    const env = rmsEnvelope(signal([[0.1, 1000]]));
    expect(env.length).toBe(19);
    expect(env[0]).toBe(1000);
  });

  it("returns nothing for audio shorter than two hops", () => {
    expect(rmsEnvelope(new Int16Array(100)).length).toBe(0);
  });
});

describe("findSilences", () => {
  it("finds pauses of 140 ms or more, plus leading and trailing quiet", () => {
    const env = rmsEnvelope(
      signal([
        [0.05, 0],
        [0.5, 8000],
        [0.1, 0],
        [0.5, 8000],
        [0.3, 0],
        [0.5, 8000],
        [0.2, 0],
      ]),
    );
    const found = findSilences(env).map(([a, b]) => [Number(a.toFixed(3)), Number(b.toFixed(3))]);
    expect(found).toEqual([
      [0, 0.045],
      [1.15, 1.445],
      [1.95, 2.145],
    ]);
  });

  it("handles an empty envelope", () => {
    expect(findSilences(new Float64Array())).toEqual([]);
  });
});
