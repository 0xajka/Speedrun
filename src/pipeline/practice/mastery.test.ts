import { describe, expect, it } from "vitest";
import { gradeWritten, masteryOf, mixCourses, takeSet } from "./mastery.ts";

const at = (iso: string, form: string, correct = true) => ({ at: new Date(iso), form, correct });

describe("masteryOf", () => {
  const cases: readonly {
    readonly name: string;
    readonly attempts: ReturnType<typeof at>[];
    readonly zone?: string;
    readonly resetAt?: string;
    readonly expected: "new" | "learning" | "known";
  }[] = [
    { name: "no attempts is new", attempts: [], expected: "new" },
    {
      name: "one right answer is learning",
      attempts: [at("2026-12-01T10:00:00Z", "recall")],
      expected: "learning",
    },
    {
      name: "a first answer that is wrong is learning",
      attempts: [at("2026-12-01T10:00:00Z", "recall", false)],
      expected: "learning",
    },
    {
      name: "two forms on two days, a day apart, is known",
      attempts: [at("2026-12-01T10:00:00Z", "recall"), at("2026-12-02T10:00:00Z", "application")],
      expected: "known",
    },
    {
      name: "two forms in one session is learning",
      attempts: [at("2026-12-01T10:00:00Z", "recall"), at("2026-12-01T10:05:00Z", "application")],
      expected: "learning",
    },
    {
      name: "the same form on two days is learning",
      attempts: [at("2026-12-01T10:00:00Z", "recall"), at("2026-12-03T10:00:00Z", "recall")],
      expected: "learning",
    },
    {
      name: "minutes apart across midnight is learning",
      attempts: [at("2026-12-01T23:58:00Z", "recall"), at("2026-12-02T00:02:00Z", "application")],
      expected: "learning",
    },
    {
      name: "midnight is read in the learner's zone",
      zone: "America/Chicago",
      attempts: [at("2026-12-02T05:58:00Z", "recall"), at("2026-12-02T06:02:00Z", "application")],
      expected: "learning",
    },
    {
      name: "12 hours apart on different calendar days is known",
      attempts: [at("2026-12-01T20:00:00Z", "recall"), at("2026-12-02T08:00:00Z", "application")],
      expected: "known",
    },
    {
      name: "just under 12 hours apart on different days is learning",
      attempts: [at("2026-12-01T20:00:00Z", "recall"), at("2026-12-02T07:59:00Z", "application")],
      expected: "learning",
    },
    {
      name: "more than 12 hours apart on the same calendar day is learning",
      attempts: [at("2026-12-01T00:30:00Z", "recall"), at("2026-12-01T13:00:00Z", "application")],
      expected: "learning",
    },
    {
      name: "a wrong answer after known returns the atom to learning",
      attempts: [
        at("2026-12-01T10:00:00Z", "recall"),
        at("2026-12-02T10:00:00Z", "application"),
        at("2026-12-05T10:00:00Z", "recall", false),
      ],
      expected: "learning",
    },
    {
      name: "after a miss the evidence starts again",
      attempts: [
        at("2026-12-01T10:00:00Z", "recall"),
        at("2026-12-02T10:00:00Z", "application"),
        at("2026-12-05T10:00:00Z", "recall", false),
        at("2026-12-06T10:00:00Z", "application"),
      ],
      expected: "learning",
    },
    {
      name: "known again once the evidence is rebuilt after a miss",
      attempts: [
        at("2026-12-05T10:00:00Z", "recall", false),
        at("2026-12-06T10:00:00Z", "application"),
        at("2026-12-07T10:00:00Z", "recall"),
      ],
      expected: "known",
    },
    {
      name: "answers before an edit's reset do not count, so one right answer after it is learning",
      resetAt: "2026-12-04T00:00:00Z",
      attempts: [
        at("2026-12-01T10:00:00Z", "recall"),
        at("2026-12-02T10:00:00Z", "application"),
        at("2026-12-05T10:00:00Z", "recall"),
      ],
      expected: "learning",
    },
    {
      name: "answers on both sides of a reset count only from the reset on",
      resetAt: "2026-12-04T00:00:00Z",
      attempts: [
        at("2026-12-01T10:00:00Z", "recall"),
        at("2026-12-05T10:00:00Z", "recall"),
        at("2026-12-06T10:00:00Z", "application"),
      ],
      expected: "known",
    },
    {
      name: "the order given does not matter",
      attempts: [at("2026-12-02T10:00:00Z", "application"), at("2026-12-01T10:00:00Z", "recall")],
      expected: "known",
    },
  ];

  it.each(cases)("$name", ({ attempts, zone, resetAt, expected }) => {
    expect(
      masteryOf(attempts, zone ?? "UTC", resetAt === undefined ? null : new Date(resetAt)),
    ).toBe(expected);
  });
});

describe("practice grading and sets", () => {
  it("shows the model answer at once when the grader is down", () => {
    const grade = gradeWritten({
      graderUp: false,
      atoms: ["a"],
      met: [],
      modelAnswer: "The year was 1492.",
    });
    expect(grade.shown).toBe("model");
    expect(grade.message).toBe("The year was 1492.");
  });

  it("caps a set at 20 and mixes courses in the picker's order", () => {
    const due = Array.from({ length: 21 }, (_, index) => ({
      id: `q${index}`,
      courseTitle: "One",
      prompt: "Q",
    }));
    expect(takeSet(due).set).toHaveLength(20);
    expect(takeSet(due).keepGoing).toBe(true);
    const mixed = mixCourses(
      [
        { title: "Beta", items: [{ id: "b", courseTitle: "Beta", prompt: "B" }] },
        { title: "Alpha", items: [{ id: "a", courseTitle: "Alpha", prompt: "A" }] },
      ],
      ["Alpha", "Beta"],
    );
    expect(mixed.map((item) => item.courseTitle)).toEqual(["Alpha", "Beta"]);
  });
});
