import { expect, it } from "vitest";
import { topicOf } from "../course/cells.ts";
import { fakeLlm, queuedLlm } from "../llm/fake-llm.ts";
import { fixtureCourse } from "../run/fixture-course.ts";
import { withApplications } from "./application.ts";
import type { ScriptDesign } from "./design-schema.ts";
import { instructionPlan } from "./instruction-plan.ts";
import { applyDesign, designBrief, designScript } from "./script-design.ts";
import { buildTopicPrompt } from "./topic-prompt.ts";

const cell = { kind: "topic", id: "T-1.A::alpha" } as const;

function example() {
  const course = fixtureCourse();
  const topic = topicOf(course, cell.id);
  topic.term = "Distance";
  topic.definition = "Distance measures the entire path traveled.";
  topic.example = {
    label: "A train",
    why: "The train covers two miles in each direction, so it travels four miles.",
  };
  topic.learnerCan = "Explain why the trip back counts.";
  topic.closing = { mode: "bound", scopeLimit: "The return trip still adds to the distance." };
  topic.atoms = ["A train can have many cars."];
  const brief = designBrief(course, cell);
  const ids = brief.assigned.flatMap((move) => move.required);
  const design: ScriptDesign = {
    learnerCan: brief.learnerCan,
    bigIdea: brief.bigIdea,
    selection: {
      primary: brief.primary,
      example: brief.example,
      support: ids.filter((id) => id !== brief.primary && id !== brief.example),
      objective: "Count both parts of a trip.",
      meaning: "Add up the path.",
      rationale: "A return trip isolates length from position.",
    },
    steps: brief.assigned.map(({ paragraph, required }) => ({
      paragraph,
      purpose: "Explain how to count the path",
      explain: "Both legs add to distance.",
      sourceIds: required,
    })),
  };
  return { course, brief, design };
}

it("makes distinct decisions from admitted facts before the writer sees a plan", async () => {
  const { course, brief, design } = example();
  const runner = queuedLlm([
    JSON.stringify(design.selection),
    JSON.stringify({ steps: design.steps }),
  ]);
  const history = [{ id: "previous", term: "Path", script: "A path connects points." }];
  const planned = await designScript(runner.llm, "writer", brief, history);
  expect(runner.requests.map((r) => r.label)).toEqual([
    "select teaching facts",
    "plan teaching moves",
  ]);
  for (const r of runner.requests) {
    expect(r.user).toContain("A path connects points.");
    expect(r.user).toContain("Explain why the trip back counts.");
  }
  expect(runner.requests[0]?.user).toContain("many cars");
  expect(runner.requests[1]?.user).not.toContain("many cars");
  const plan = applyDesign(course, cell, planned);
  expect(plan.objectives).toHaveLength(4);
  expect(plan.steps[1]?.statements).toContain("A train");
  expect(buildTopicPrompt(course, cell.id, "short-video", plan)).not.toContain("many cars");
});

it("blocks a made-up example at selection before any planning or writing", async () => {
  const { brief, design } = example();
  const fake = fakeLlm(() => JSON.stringify({ ...design.selection, example: "scoreboard" }));
  await expect(designScript(fake.llm, "writer", brief, [])).rejects.toThrow(
    /unsupported teaching source/,
  );
  expect(fake.requests.map((r) => r.label)).toEqual([
    "select teaching facts",
    "select teaching facts",
  ]);
});

it("preserves assigned facts alongside a licensed example and a boundary", async () => {
  const { course, design } = example();
  const topic = topicOf(course, cell.id);
  const count = "Add the lengths of the two legs of the trip.";
  const limit = "A change of direction does not subtract miles.";
  const stray = "The ticket costs five dollars.";
  topic.atoms.push(count, limit);
  topic.kit = {
    beats: [
      { beat: "name and definition", statements: [topic.definition] },
      { beat: "one example and why", statements: [count, count, stray] },
      { beat: "nearest contrast", statements: [limit] },
    ],
    otherNames: [],
    sayAs: [],
    exhibits: [],
    imageKind: "none",
  };
  const archived = designBrief(course, cell, { mode: "sequenced" });
  const brief = designBrief(course, cell, { mode: "focused" });
  expect(brief.facts).toEqual(archived.facts);
  expect(brief.facts.map((f) => f.statement)).not.toContain(stray);
  const plan = instructionPlan(course, cell);
  expect(withApplications(course, cell, "declarative", plan)).toBe(plan);
  expect(withApplications(course, cell, "generalized", plan).applicationIds).toEqual([
    `${cell.id}#2`,
  ]);
  const required = (n: number) => brief.assigned[n]?.required;
  expect(required(1)).toEqual([...(design.steps[1]?.sourceIds ?? []), `${cell.id}#2`]);
  expect(required(2)).toEqual([...(design.steps[2]?.sourceIds ?? []), `${cell.id}#3`]);
  expect(archived.assigned[1]?.required).toEqual(design.steps[1]?.sourceIds);
  const run = fakeLlm(() => JSON.stringify(design.selection));
  await expect(designScript(run.llm, "writer", brief, [])).rejects.toThrow(
    "Cannot drop a required objective",
  );
  expect(() => applyDesign(course, cell, design, { mode: "focused" })).toThrow(
    "Cannot drop a required objective",
  );
});

it("refuses a plan that drops, borrows, duplicates, or misplaces a source", () => {
  const { course, design } = example();
  const apply = () => applyDesign(course, cell, design);
  const [opening, middle] = design.steps;
  if (!opening || !middle) throw new Error("Expected a worked example");
  const first = opening.sourceIds;
  opening.sourceIds = middle.sourceIds;
  expect(apply).toThrow(/assigned sources/);
  opening.sourceIds = [...first, ...first];
  expect(apply).toThrow(/assigned sources/);
  opening.sourceIds = [...first, "other"];
  expect(apply).toThrow(/Unselected/);
  opening.sourceIds = first;
  design.selection.support = [];
  expect(apply).toThrow(/drop a required/);
});

it("keeps author intent out of evidence and does not present a definition as its own limit", async () => {
  const { course, design } = example();
  const topic = topicOf(course, cell.id);
  topic.closing = { mode: "bound", scopeLimit: topic.definition };
  topic.example = null;
  const brief = designBrief(course, cell);
  const source = brief.primary;
  design.selection = { ...design.selection, support: [], example: null };
  design.steps = design.steps.map((step) => ({ ...step, sourceIds: [source] }));
  const plan = applyDesign(course, cell, design);
  expect(plan.example).toBeNull();
  expect(plan.objectives).toEqual([{ id: source, statement: topic.definition }]);
  const prompt = buildTopicPrompt(course, cell.id, "short-video", plan);
  expect(prompt).toContain("No limiting case was supplied.");
  expect(prompt).not.toContain("Limit to demonstrate:");
  expect(prompt).not.toContain("Use the positive case assigned to this topic alone.");
  topic.learnerCan = "A different task.";
  expect(() => applyDesign(course, cell, design)).toThrow(/intent changed/);
});
