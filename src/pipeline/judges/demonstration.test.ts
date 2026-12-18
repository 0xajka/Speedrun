import { expect, it } from "vitest";
import { topicOf } from "../course/cells.ts";
import { instructionPlan } from "../prompts/instruction-plan.ts";
import { fixtureCourse } from "../run/fixture-course.ts";
import { demonstrationGate } from "./demonstration.ts";

function memoryPlan(facts: string[]) {
  const course = fixtureCourse();
  const cell = { kind: "topic", id: "T-1.A::alpha" } as const;
  const topic = topicOf(course, cell.id);
  topic.term = "Working memory";
  topic.definition = "Working memory involves holding information in mind and using it.";
  topic.closing = { mode: "bound", scopeLimit: topic.definition };
  topic.atoms = [topic.definition, ...facts];
  topic.example = null;
  return instructionPlan(course, cell);
}

it("rejects the old scoreboard narration even when the writer declares no named examples", () => {
  const script = [
    "Working memory holds information in mind while you use it.",
    "The scoreboard goes dark at eight points. The team scores two more. A fan uses working memory to add two to the eight she remembers and get ten.",
    "Working memory lets you update a number. Short-term memory lets you repeat it unchanged.",
  ].join("\n\n");
  expect(demonstrationGate(memoryPlan([]), script)).toMatchObject({
    pass: false,
    detail: expect.stringContaining("8, 2, 10"),
  });
});

it("accepts the same digits in spoken form and flags an added digit", () => {
  const plan = memoryPlan(["Sort 6, 9, 4, 7 to get 4, 6, 7, 9."]);
  const script =
    "Working memory lets you use a list.\n\nSix, nine, four, seven becomes four, six, seven, nine.\n\nWorking memory helps you compare numbers.";
  expect(demonstrationGate(plan, script).pass).toBe(true);
  expect(demonstrationGate(plan, script.replace("seven", "eleven")).pass).toBe(false);
  expect(demonstrationGate(plan, script.replace("\n\n", " ")).pass).toBe(false);
});
