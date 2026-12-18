import { expect, it } from "vitest";
import { lessonOf, topicOf } from "../course/cells.ts";
import { miniCourse } from "../course/fixtures/mini-course.ts";
import { instructionPlan } from "./instruction-plan.ts";

const lesson = "MINI-rhythm";
const map = { kind: "topic", id: `${lesson}::click-track` } as const;

it("maps the definition, assigned example, facts and boundary to direct instruction", () => {
  const course = miniCourse();
  const plan = instructionPlan(course, map);
  expect(plan).toEqual(instructionPlan(course, map));
  expect(plan.example).toEqual(topicOf(course, map.id).example);
  expect(plan.prior).toEqual(["Timing aid"]);
  expect(plan.related).toContain("Beat (pulse) counter");
  expect(plan.steps[0]?.statements).toContain("Faster clicks mean a quicker beat.");
  expect(plan.steps[1]?.statements).toContain("one tick marks each beat");
  expect(new Set(plan.steps.flatMap((step) => step.objectiveIds))).toEqual(
    new Set(plan.objectives.map((o) => o.id)),
  );
});
it("models a generic case without borrowing or inventing a named example", () => {
  const course = miniCourse();
  topicOf(course, map.id).example = { label: "a time signature", why: "a forbidden example" };
  const plan = instructionPlan(course, map);
  expect(plan.example).toBeNull();
  expect(plan.steps[1]?.move).toBe("model");
  expect(JSON.stringify(plan)).not.toContain("forbidden example");
  expect(plan.guidance.join(" ")).toContain("unnamed case");
});
it("corrects a false rule using the genuine definition", () => {
  const course = miniCourse();
  const cell = { kind: "topic", id: "MINI-silence::rest-symbol" } as const;
  const topic = topicOf(course, cell.id);
  topic.closing = { mode: "misrule", mistakenBelief: "The beat stops during a rest." };
  topic.atoms.push("The beat stops during a rest.");
  const plan = instructionPlan(course, cell);
  expect(plan.steps.at(-1)).toMatchObject({
    move: "correct",
    misconception: "The beat stops during a rest.",
    statements: [topic.definition],
  });
  expect(plan.objectives.map((o) => o.statement)).not.toContain("The beat stops during a rest.");
});
it("explains the group idea and members without a retrieval cue", () => {
  const course = miniCourse();
  const plan = instructionPlan(course, { kind: "lesson", id: lesson });
  expect(plan.steps.map((s) => s.move)).toEqual([
    "explain",
    "define",
    "compare",
    "synthesize",
    "correct",
  ]);
  expect(plan.steps[0]?.statements).toContain("A beat is a unit of musical time.");
  expect(plan.example).toBeNull();
  expect(plan.guidance.join(" ")).toContain("Never ask");
});
it("keeps curriculum language and the sourced kit in the teaching sequence", () => {
  const course = miniCourse();
  const statement = "Darker tones usually indicate a greater proportion.";
  lessonOf(course, lesson).curriculumExcerpt = "  Compare the two cues.\nKeep the qualifier. ";
  const topic = topicOf(course, map.id);
  topic.kit = {
    beats: [{ beat: "name and definition", statements: [statement] }],
    otherNames: [],
    sayAs: [],
    exhibits: [],
    imageKind: "none",
  };
  const plan = instructionPlan(course, map);
  expect(plan.curriculumExcerpt).toBe("  Compare the two cues.\nKeep the qualifier. ");
  expect(plan.steps[0]?.statements).toContain(statement);
  expect(plan.objectives).toContainEqual({ id: `${map.id}#kit-1-1`, statement });
});
it("offers only the five most recent prior terms in playback order", () => {
  const course = miniCourse();
  const first = course.order[0];
  if (!first) throw new Error("Expected a timing lesson");
  course.order.unshift(
    ...["Old", "Second", "Third", "Fourth", "Fifth"].map((term) => ({ ...first, term })),
  );
  expect(instructionPlan(course, map).prior).toEqual([
    "Second",
    "Third",
    "Fourth",
    "Fifth",
    "Timing aid",
  ]);
});
