import { describe, expect, it } from "vitest";
import { allCells, topicOf } from "../../course/cells.ts";
import { indexCourse } from "../../course/course-index.ts";
import { miniCourse } from "../../course/fixtures/mini-course.ts";
import type { Cell, CourseTopic } from "../../course/types.ts";
import { withUnitReviews } from "../../course/unit-review.ts";
import { teachingPlanFor } from "./teaching-plan.ts";

const lessonId = "MINI-rhythm";
const clickTrack: Cell = { kind: "topic", id: `${lessonId}::click-track` };
const rest: Cell = { kind: "topic", id: "MINI-silence::rest-symbol" };
const recap: Cell = { kind: "lesson", id: lessonId };

describe("the evidence behind a spoken learning check", () => {
  it("gives the learner the case, withholds its reason and uses the actual boundary for feedback", () => {
    const plan = teachingPlanFor(miniCourse(), clickTrack);
    expect(plan.budget).toEqual({ aim: 70, cap: 100 });
    expect(plan.prior).toEqual([
      { topicId: `${lessonId}::timing-aid`, term: "Timing aid", intervening: 0, unit: "topic" },
    ]);
    const [intro, practice, feedback] = plan.steps;
    expect(intro?.sources[0]?.statement).toBe("A click track plays short sounds to mark the beat.");
    expect(practice?.sources.map((s) => s.statement)).toEqual([
      'a recorded "tick" loop',
      "one tick marks each beat",
    ]);
    expect(feedback?.sources.map((s) => s.statement)).toContain(
      "hearing a sound versus reading a count",
    );
    expect(plan.checks[0]).toMatchObject({
      kind: "justify",
      cue: { paragraph: 2, position: "penultimate" },
      answer: { paragraph: 2, sourceIds: [`${clickTrack.id}#why`] },
      feedback: {
        paragraph: 3,
        sourceIds: [`${clickTrack.id}#contrast`, `${lessonId}::beat-counter#definition`],
      },
    });
  });

  it("never treats the planned false rule as the answer or teaches a sibling's unassigned example", () => {
    const plan = teachingPlanFor(miniCourse(), rest);
    expect(plan.steps[2]?.move).toBe("correct");
    expect(plan.checks[0].answer.sourceIds).not.toContain(`${rest.id}#misconception`);
    expect(plan.checks[0].feedback.sourceIds).toContain(`${rest.id}#definition`);
    const id = `${lessonId}::beat-counter`;
    const noExample = teachingPlanFor(miniCourse(), { kind: "topic", id });
    expect(JSON.stringify(noExample)).not.toContain("recorded");
    expect(noExample.checks[0].kind).toBe("distinguish");
    expect(noExample.prior.some(({ topicId }) => topicId === clickTrack.id)).toBe(true);
  });

  it("keeps a missing limit and a sparse packet out of the answer key", () => {
    const course = miniCourse();
    const topic = topicOf(course, rest.id);
    topic.atoms = [];
    topic.example = null;
    topic.closing = { mode: "bound", scopeLimit: "Stay within the supplied facts." };
    const plan = teachingPlanFor(course, rest);
    expect(plan.checks[0].kind).toBe("recall");
    expect(plan.checks[0].answer.sourceIds).toEqual([`${rest.id}#definition`]);
    expect(JSON.stringify(plan)).not.toContain("Stay within");
  });

  it("uses an unassigned detail as a clue, without treating it as an authored example or an answer", () => {
    const course = miniCourse();
    const topic = topicOf(course, rest.id);
    const trap = "The beat stops during a rest.";
    const detail = "Drum parts can show when to pause.";
    topic.closing = { mode: "misrule", mistakenBelief: trap };
    topic.atoms = [topic.definition, trap, detail];
    topic.example = { label: "arrow", why: `${trap} ` };
    const plan = teachingPlanFor(course, rest);
    expect(plan.steps[1]?.sources).toEqual([
      { id: `${rest.id}#3`, role: "clue", statement: detail },
    ]);
    expect(plan.checks[0].answer.sourceIds).toEqual([`${rest.id}#1`]);
  });

  it("asks where a rule applies before disclosing the actual limit", () => {
    const course = miniCourse();
    const topic = topicOf(course, rest.id);
    const limit = "A vertical line has no defined slope.";
    topic.type = "principle";
    topic.definition =
      "Slope is the change in height divided by the change in horizontal distance.";
    topic.atoms = [topic.definition, limit];
    topic.closing = { mode: "bound", scopeLimit: limit };
    const check = teachingPlanFor(course, rest).checks[0];
    expect(check).toMatchObject({
      kind: "applyLimit",
      cue: { paragraph: 2, position: "last" },
      answer: { paragraph: 3, sourceIds: [`${rest.id}#2`] },
    });
  });

  it("fades just the final worked operation, linked to the original atom rather than the beat order", () => {
    const course = miniCourse();
    const topic = topicOf(course, rest.id);
    const given = "Subtract three from both sides to get twice x equals eight.";
    const withheld = "Divide both sides by two to get x equals four.";
    const mistake = "Changing only one side breaks the balance.";
    const problem: CourseTopic = {
      ...topic,
      term: "Two-step equations",
      type: "procedure",
      example: null,
      definition: "A two-step equation needs two operations to find the unknown.",
      atoms: [withheld, mistake, given],
      closing: { mode: "misrule", mistakenBelief: mistake },
      kit: {
        beats: [
          { beat: "when to use it", statements: [] },
          {
            beat: "the steps on a worked case",
            statements: [given, ` ${mistake}`, given, withheld],
          },
          { beat: "the common mistake", statements: [mistake] },
        ],
        exhibits: [],
        imageKind: "none",
        sayAs: [],
        otherNames: [],
      },
    };
    Object.assign(topic, problem);
    const plan = teachingPlanFor(course, rest);
    expect(plan.steps[1]?.sources.map((s) => s.id)).toEqual([`${rest.id}#3`, `${rest.id}#1`]);
    expect(plan.checks[0]).toMatchObject({
      kind: "complete",
      answer: { sourceIds: [`${rest.id}#1`] },
      feedback: { sourceIds: [`${rest.id}#2`, `${rest.id}#definition`] },
    });
    topic.type = "event";
    expect(teachingPlanFor(course, rest).checks[0].kind).not.toBe("complete");
  });

  it("revisits the least recent member after intervening topics, leaving the low tier out of the recap", () => {
    const course = miniCourse();
    const plan = teachingPlanFor(course, recap);
    expect(plan.prior.map(({ term, intervening }) => [term, intervening])).toEqual([
      ["Timing aid", 3],
      ["Tempo marking", 0],
    ]);
    expect(plan.checks[0].cue).toEqual({ paragraph: 1, position: "last" });
    expect(plan.steps.map((step) => step.paragraph)).toEqual([1, 2, 3, 4, 5]);
    expect(plan.budget).toEqual({ aim: 90, cap: 110 });
    expect(JSON.stringify(plan)).not.toContain("Click track");
    expect(JSON.stringify(plan)).not.toContain("printed speed");
  });

  it("retrieves a single member without requiring an unsupported comparison", () => {
    const plan = teachingPlanFor(miniCourse(), { kind: "lesson", id: "MINI-silence" });
    expect(plan.checks[0].kind).toBe("recall");
    expect(plan.steps[2]?.move).toBe("apply");
  });

  it("uses the actual lesson statements for a delayed unit review", () => {
    const file = miniCourse().file;
    const lessons = file.units.flatMap((unit) => unit.lessons);
    const reviewed = withUnitReviews(
      {
        ...file,
        units: [{ unit: 1, title: "Playing together", lessons }],
      },
      () => "review",
    );
    const course = indexCourse(reviewed, "review", []);
    const plan = teachingPlanFor(course, { kind: "lesson", id: "review" });
    expect(plan.type).toBe("unitReview");
    expect(plan.prior.map(({ intervening, unit }) => [intervening, unit])).toEqual([
      [1, "lesson"],
      [0, "lesson"],
    ]);
    expect(plan.steps[1]?.sources.map(({ statement }) => statement)).toEqual(
      lessons.map((l) => l.statement),
    );
    expect(plan.steps).toHaveLength(4);
  });

  it("keeps only real earlier prerequisites, without counting synthetic review members as topics", () => {
    const file = miniCourse().file;
    const first = file.units[0]?.lessons[0];
    const next = file.units[1]?.lessons[0];
    if (!first || !next) throw new Error("expected two lessons");
    const oneUnit = withUnitReviews(
      { ...file, units: [{ unit: 1, title: "Playing together", lessons: [first, next] }] },
      () => "review",
    );
    const review = oneUnit.units[0]?.lessons.at(-1);
    if (!review) throw new Error("expected a review");
    const course = indexCourse(
      { ...file, units: [{ unit: 1, title: "Playing together", lessons: [first, review, next] }] },
      "ordered",
      [],
    );
    const prior = [clickTrack.id, clickTrack.id, "missing", rest.id, review.topics[0]?.id ?? ""];
    const plan = teachingPlanFor(course, rest, prior);
    expect(plan.prior).toEqual([
      { topicId: clickTrack.id, term: "Click track", intervening: 2, unit: "topic" },
    ]);
    expect(
      teachingPlanFor(course, clickTrack, [rest.id]).prior.map(({ topicId }) => topicId),
    ).toEqual([`${lessonId}::timing-aid`]);
    expect(teachingPlanFor(course, rest).prior).toEqual([]);
  });

  it("uses an exact repeated meaning as a cue when the graph has no link", () => {
    const course = miniCourse();
    const earlier = topicOf(course, clickTrack.id);
    topicOf(course, rest.id).atoms.push(earlier.definition);
    expect(teachingPlanFor(course, rest).prior.map(({ topicId }) => topicId)).toEqual([
      clickTrack.id,
    ]);
  });

  it("uses a real contrast within the roadmap before falling back to the oldest and newest ideas", () => {
    const file = miniCourse().file;
    const lesson = file.units[0]?.lessons[0];
    if (!lesson) throw new Error("expected a lesson");
    for (const topic of lesson.topics) topic.parentId = null;
    const plan = teachingPlanFor(indexCourse(file, "flat", []), recap);
    expect(plan.checks[0].answer.sourceIds).toEqual([
      `${clickTrack.id}#definition`,
      `${lessonId}::beat-counter#definition`,
    ]);
    expect(plan.steps[1]?.sources).toHaveLength(4);
    expect(plan.budget).toEqual({ aim: 130, cap: 150 });
  });

  it("predicts an end state only after its trigger and uses the supplied outcome as the key", () => {
    const course = miniCourse();
    const topic = topicOf(course, rest.id);
    const change = "Water cools as it loses heat.";
    const state = "The water freezes when it reaches its freezing point.";
    Object.assign(topic, {
      type: "process",
      definition: "Freezing turns a liquid into a solid.",
      example: null,
      atoms: [change, state],
      kit: {
        beats: [
          { beat: "start state", statements: [] },
          { beat: "the linked steps", statements: [change] },
          { beat: "end state", statements: [state] },
        ],
        otherNames: [],
        sayAs: [],
        exhibits: [],
        imageKind: "none",
      },
    } satisfies Partial<CourseTopic>);
    const plan = teachingPlanFor(course, rest);
    expect(plan.checks[0]).toMatchObject({
      kind: "predict",
      cue: { paragraph: 2, position: "last" },
      answer: { paragraph: 3, sourceIds: [`${rest.id}#2`] },
    });
    expect(plan.steps[1]?.sources[0]?.statement).toBe(change);
    expect(plan.steps[2]?.sources[0]?.statement).toBe(state);
    expect(JSON.stringify(plan)).not.toContain("north");
  });

  it("resolves every answer and feedback reference and keeps each cue before the reveal", () => {
    const course = miniCourse();
    for (const cell of allCells(course)) {
      const plan = teachingPlanFor(course, cell);
      const allSources = plan.steps.flatMap((step) => step.sources);
      const check = plan.checks[0];
      for (const target of [check.answer, check.feedback]) {
        expect(target.sourceIds.length).toBeGreaterThan(0);
        for (const id of target.sourceIds) {
          expect(allSources.find((s) => s.id === id)?.statement.trim()).toBeTruthy();
        }
      }
      if (check.cue.paragraph === check.answer.paragraph) {
        expect(check.cue.position).toBe("penultimate");
      } else expect(check.cue.paragraph).toBeLessThan(check.answer.paragraph);
    }
  });
});
