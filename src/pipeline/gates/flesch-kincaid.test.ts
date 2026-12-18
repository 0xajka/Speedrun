import { describe, expect, it } from "vitest";
import { estimateReadingGrade, legacyRound, sentenceCount } from "./flesch-kincaid.ts";

describe("estimateReadingGrade", () => {
  it("scores plain short sentences low", () => {
    expect(estimateReadingGrade("The cat sat on the mat. The dog ran to the park.")).toBe(-1.5);
  });

  it("scores long polysyllabic prose high", () => {
    const grade = estimateReadingGrade(
      "Neurotransmitters communicate electrochemical information across specialized synaptic junctions between interconnected neurons.",
    );
    expect(grade).toBeGreaterThan(20);
  });

  it("returns zero for empty text", () => {
    expect(estimateReadingGrade("   ")).toBe(0);
  });

  it("ignores sentences of two words or fewer", () => {
    expect(sentenceCount("Yes. It is true. The cell fires a signal.")).toBe(2);
  });

  it("rounds half away from zero like textstat", () => {
    expect(legacyRound(2.25, 1)).toBe(2.3);
    expect(legacyRound(-2.25, 1)).toBe(-2.3);
    expect(legacyRound(0, 1)).toBe(0);
  });
});
