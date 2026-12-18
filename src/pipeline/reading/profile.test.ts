import { describe, expect, it } from "vitest";
import { readingProfile } from "./profile.ts";

describe("readingProfile", () => {
  it("falls back to grade 9 when the brief names no audience", () => {
    expect(readingProfile(undefined)).toEqual({
      topicFkMax: 9,
      introFkMax: 8,
      vocabMinSyllables: 1,
    });
  });

  it("reads the grade the brief names", () => {
    expect(readingProfile("Students in 5th grade").topicFkMax).toBe(5);
    expect(readingProfile("a class at grade 7").topicFkMax).toBe(7);
  });

  it("maps a described audience to a grade", () => {
    expect(readingProfile("curious elementary school kids").topicFkMax).toBe(5);
    expect(readingProfile("High school students preparing for an exam").topicFkMax).toBe(9);
    expect(readingProfile("first-year undergraduates").topicFkMax).toBe(12);
    expect(readingProfile("working ICU clinicians").topicFkMax).toBe(14);
  });

  it("loosens the word check for older audiences and keeps it strict for younger ones", () => {
    expect(readingProfile("10-year-old grade 4").vocabMinSyllables).toBe(1);
    expect(readingProfile("college students").vocabMinSyllables).toBe(3);
    expect(readingProfile("graduate students").vocabMinSyllables).toBe(4);
  });
});
