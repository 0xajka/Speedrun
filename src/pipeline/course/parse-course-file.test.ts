import { describe, expect, it } from "vitest";
import { miniCourseJson } from "./fixtures/mini-course.ts";
import { parseCourseFile } from "./parse-course-file.ts";

function topicJson(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "E-1::a",
    term: "a",
    grain: "standalone",
    parentId: null,
    definition: "A is a thing.",
    atoms: ["fact"],
    example: null,
    closing: { mode: "bound", scopeLimit: "not b" },
    ...overrides,
  };
}

function courseWith(topic: Record<string, unknown>, lesson: Record<string, unknown> = {}): unknown {
  return {
    courseName: "C",
    courseCode: "C",
    units: [
      {
        unit: 1,
        title: "U",
        lessons: [
          {
            id: "E-1",
            title: "t",
            statement: "s",
            introMisconception: null,
            topics: [topic],
            ...lesson,
          },
        ],
      },
    ],
  };
}

describe("parseCourseFile", () => {
  it("reads a minimal course and defaults missing LESSON facts to none", () => {
    const problems: string[] = [];
    const file = parseCourseFile(courseWith(topicJson({})), problems);
    expect(problems).toEqual([]);
    expect(file.units[0]?.lessons[0]?.atoms).toEqual([]);
    expect(file.units[0]?.lessons[0]).not.toHaveProperty("bigIdea");
    expect(file.units[0]?.lessons[0]?.topics[0]).not.toHaveProperty("learnerCan");
    expect(file.units[0]?.lessons[0]?.topics[0]?.closing).toEqual({
      mode: "bound",
      scopeLimit: "not b",
    });
  });

  it("omits blank teaching intent and reports malformed values against their owner", () => {
    const problems: string[] = [];
    const file = parseCourseFile(
      courseWith(topicJson({ learnerCan: " " }), { bigIdea: "" }),
      problems,
    );
    expect(problems).toEqual([]);
    expect(file.units[0]?.lessons[0]).not.toHaveProperty("bigIdea");
    expect(file.units[0]?.lessons[0]?.topics[0]).not.toHaveProperty("learnerCan");
    parseCourseFile(courseWith(topicJson({ learnerCan: [] }), { bigIdea: 5 }), problems);
    expect(problems).toEqual([
      "Expected text at E-1::a.learnerCan.",
      "Expected text at E-1.bigIdea.",
    ]);
  });

  it("treats a missing example as none", () => {
    const problems: string[] = [];
    const { example: _dropped, ...withoutExample } = topicJson({});
    const file = parseCourseFile(courseWith(withoutExample), problems);
    expect(problems).toEqual([]);
    expect(file.units[0]?.lessons[0]?.topics[0]?.example).toBeNull();
  });

  it("names the topic in each payload problem", () => {
    const problems: string[] = [];
    parseCourseFile(
      courseWith(
        topicJson({
          definition: " ",
          example: { label: "x", why: "" },
          closing: { mode: "misrule", mistakenBelief: "" },
        }),
      ),
      problems,
    );
    expect(problems).toEqual([
      "E-1::a: definition is empty",
      "E-1::a: example needs both label and why (or be null)",
      "E-1::a.closing requires a nonempty mistakenBelief.",
    ]);
  });
});

describe("a saved review lesson", () => {
  it("keeps its review flag on load, so it is a recap cell and no topic cells", () => {
    const base = miniCourseJson() as { units: { lessons: Record<string, unknown>[] }[] };
    const lesson = base.units[0]?.lessons[0];
    if (!lesson) throw new Error("fixture has no lesson");
    lesson.review = true;
    const problems: string[] = [];
    const file = parseCourseFile(base, problems);
    expect(file.units[0]?.lessons[0]?.review).toBe(true);
  });
});
