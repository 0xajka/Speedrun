import { describe, expect, it } from "vitest";
import { checkClosingContext } from "../../gates/closing-context.ts";
import { courseOutline, outlineTopicCount } from "../../scoping/records.ts";
import { standInOutline, standInSubject } from "./course-content.ts";

describe("standInSubject", () => {
  it("drops the leading wish and the closing punctuation", () => {
    expect(standInSubject("I want to learn sourdough baking.")).toBe("sourdough baking");
    expect(standInSubject("Pass AP US History")).toBe("AP US History");
    expect(standInSubject("Rust")).toBe("Rust");
    expect(standInSubject("learn to juggle")).toBe("juggle");
    expect(standInSubject("Learn the basics of photosynthesis for a short demo course.")).toBe(
      "photosynthesis",
    );
  });

  it("cuts a long goal at a word boundary", () => {
    const subject = standInSubject(`learn ${"quantum chromodynamics ".repeat(8)}`);
    expect(subject.length).toBeLessThanOrEqual(60);
    expect(subject.endsWith(" ")).toBe(false);
  });
});

describe("standInOutline", () => {
  it("builds different outlines for different goals", () => {
    const a = standInOutline("learn sourdough baking", ["beginner", "quick overview"]);
    const b = standInOutline("learn Rust", ["beginner", "quick overview"]);
    expect(JSON.stringify(a)).not.toBe(JSON.stringify(b));
    expect(a.units[0]?.title).toBe("Getting started with sourdough baking");
  });

  it("grows with a thorough answer and shrinks for a learner who knows the basics", () => {
    const quick = standInOutline("learn Rust", ["a beginner", "a quick overview"]);
    const thorough = standInOutline("learn Rust", ["a beginner", "a thorough course"]);
    const advanced = standInOutline("learn Rust", [
      "I know the basics already",
      "a quick overview",
    ]);
    expect(outlineTopicCount(quick)).toBe(6);
    expect(outlineTopicCount(thorough)).toBe(12);
    expect(advanced.units).toHaveLength(2);
    expect(outlineTopicCount(advanced)).toBe(4);
  });
});

describe("courseOutline", () => {
  it("reads the stand-in outline in the outliner's draft shape and refuses an empty unit", () => {
    const outline = standInOutline("learn Rust", ["a beginner", "a quick overview"]);
    expect(courseOutline.safeParse(outline).success).toBe(true);
    expect(outline.units[0]?.topics[0]).toEqual({
      name: "What Rust is",
      anchor: null,
    });
    expect(courseOutline.safeParse({ units: [{ title: "Empty", topics: [] }] }).success).toBe(
      false,
    );
  });
});

describe("standInOutline answers", () => {
  it("falls back when an answer is missing and treats a beginner as a beginner", () => {
    expect(outlineTopicCount(standInOutline("learn Rust", []))).toBe(6);
    expect(outlineTopicCount(standInOutline("learn Rust", ["I know nothing"]))).toBe(6);
    expect(outlineTopicCount(standInOutline("learn Rust", ["I know some basics"]))).toBe(4);
  });
});

describe("standInOutline long topic names", () => {
  it("every topic name passes the beat-3 gate when beat 3 opens on it", () => {
    const outline = standInOutline(`learn ${"ab cd ef gh ij kl mn op qr st uv wx yz ".repeat(3)}`, [
      "a beginner",
      "a thorough course",
    ]);
    const names = outline.units.flatMap((unit) => unit.topics.map((topic) => topic.name));
    expect(Math.max(...names.map((name) => name.split(" ").length))).toBeGreaterThan(12);
    for (const name of names) {
      const concept = { term: name, alternates: [], otherTerms: names };
      const script = `Def.\n\nExample.\n\n${name} might seem like instructions to copy.`;
      expect(checkClosingContext(script, concept).pass, name).toBe(true);
    }
  });
});
