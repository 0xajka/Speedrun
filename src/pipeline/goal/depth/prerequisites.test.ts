import { describe, expect, it } from "vitest";
import { scriptedDeps } from "../../atoms/fixtures/scripted.ts";
import { briefBlock } from "../../atoms/render.ts";
import { isToolRequest } from "../../model/types.ts";
import type { ScopeDraft } from "../../scoping/scope.ts";
import { prerequisitePlan } from "./prerequisites.ts";
import { type DepthOptions, deepGoal } from "./run.ts";

const goal = "Explain why water molecules can form hydrogen bonds";
const original = [{ label: "o1", unit: "Biology", name: "Hydrogen bonding in water" }];
const foundations = [
  { label: "o2", unit: "Chemistry", name: "Explain the partial charges in water" },
  { label: "o3", unit: "Chemistry", name: "Describe unequal electron sharing" },
  { label: "o4", unit: "Physics", name: "Identify an electron as a negatively charged particle" },
  { label: "o5", unit: "Physics", name: "Distinguish the two signs of electric charge" },
  { label: "o6", unit: "Physics", name: "Predict how unlike charges interact" },
];
const need = (objective: string, needs: string, reason: string) => ({ objective, needs, reason });
const edges = [
  need("o1", "o2", "Locate the partially positive hydrogen and a nearby electron-rich oxygen."),
  need("o1", "o6", "Explain the electrostatic contribution to attraction."),
  need("o2", "o3", "Unequal sharing leaves more negative charge near oxygen."),
  need("o3", "o4", "Explain what the bonded atoms share."),
  need("o4", "o5", "Interpret negative charge."),
  need("o6", "o5", "Recognize opposite signs."),
];
const roots = [{ objective: "o5", startingPoint: "Introduce plus and minus as two labels." }];
const proposal = { foundations, edges, roots };

describe("prerequisite closure", () => {
  it("teaches a shared foundation once and follows all chains before the goal", () => {
    const plan = prerequisitePlan(original, proposal);
    expect(plan.objectives.map((o) => o.label)).toEqual(["o5", "o4", "o3", "o2", "o6", "o1"]);
    expect(plan.objectives.at(-1)).toEqual(original[0]);
    expect(plan.edges).toEqual(edges);
  });
  it("rejects cycles, missing links, missing explanations and irrelevant expansion", () => {
    const check = (changes: Partial<typeof proposal>) => () =>
      prerequisitePlan(original, { ...proposal, ...changes });
    expect(check({ edges: [...edges, need("o4", "o3", "circular")] })).toThrow(/Circular/);
    expect(check({ edges: [...edges, need("o2", "o9", "missing")] })).toThrow(/Unknown/);
    expect(check({ edges: [...edges, ...edges] })).toThrow(/Repeated/);
    expect(check({ roots: [] })).toThrow(/starting point/);
    expect(check({ roots: [...roots, ...roots] })).toThrow(/repeated/);
    expect(check({ edges: edges.filter((e) => e.needs !== "o6") })).toThrow(/serves no goal/);
    expect(check({ foundations: [...foundations, ...foundations] })).toThrow(/Duplicate/);
  });
  it("allows an everyday goal without fabricating a foundation", () => {
    const plan = prerequisitePlan([{ label: "o1", unit: "Shape", name: "Recognize a circle" }], {
      roots: [{ objective: "o1", startingPoint: "Look at a round plate." }],
      edges: [],
      foundations: [],
    });
    expect(plan.objectives).toHaveLength(1);
  });
});

const scoped: ScopeDraft = {
  status: "complete",
  message: "Ready",
  classification: null,
  anchors: [],
  brief: {
    goal,
    anchor: null,
    audience: "Students",
    startsFrom: "learner detail",
    depth: "working",
    inScope: ["Water"],
    outOfScope: [],
    deadline: null,
    role: "learner",
    evidence: "Predict attraction",
    goalKind: "skill",
    freshness: "stable",
    language: "en",
    requestLanguage: "en",
    needs: [],
  },
  missing: [],
  choices: [],
  title: "Water",
  estimate: null,
  outline: [{ title: "Biology", topics: [{ name: "Hydrogen bonding in water", anchor: null }] }],
};

async function run(options: DepthOptions, retry = false) {
  const { deps, asked } = scriptedDeps((request, count) => {
    if (!isToolRequest(request) || request.tool.name !== "prerequisites")
      throw new Error("Unexpected model request");
    return { record: retry && count === 1 ? { ...proposal, edges: [] } : proposal };
  });
  const files = new Map<string, unknown>();
  const stages: string[] = [];
  const unavailable = async (): Promise<never> => {
    throw new Error("Unexpected web access");
  };
  const result = await deepGoal(
    goal,
    {
      scope: async () => scoped,
      research: async (brief) => {
        files.set("research-input", brief);
        files.set("research-brief", briefBlock(brief).text);
        return {
          sources: [],
          objectives: [],
          costs: [],
          fetched: [],
          dropped: [],
          verdicts: new Map(),
        };
      },
    },
    {
      options,
      step: (step) => stages.push(step),
      deps: { ...deps, search: unavailable, readPage: unavailable },
      out: {
        write: (name, value) => files.set(name, value),
        writeText: (name, value) => files.set(name, value),
        log: () => undefined,
      },
    },
  );
  return { result, stages, files, asked };
}

it("expands before collecting sources and preserves the original scope", async () => {
  const { files, stages, asked } = await run({ through: "research" });
  expect(stages).toEqual(["prerequisites", "research"]);
  expect(asked).toHaveLength(1);
  expect(asked[0]?.user).not.toContain("learner detail");
  expect(files.get("01-scope.json")).toEqual(scoped);
  expect(files.get("research-input")).toMatchObject({
    goal,
    objectives: prerequisitePlan(original, proposal).objectives,
  });
  expect(files.get("research-brief")).toContain("Assume no technical background");
});

it("repairs an incomplete graph and stops at the new checkpoint before search", async () => {
  const { result, files, asked } = await run({ through: "prerequisites" }, true);
  expect(result).toEqual({ status: "stopped", stage: "prerequisites" });
  expect(files.get("01-prerequisites.json")).toEqual(prerequisitePlan(original, proposal));
  expect(files.has("research-input")).toBe(false);
  expect(asked).toHaveLength(2);
  expect(asked[1]?.user).toContain("everyday starting point");
});

it("saves the plan and avoids research when the verified fact budget cannot cover it", async () => {
  const { result, files, stages } = await run({ through: "course", maxAtoms: 5 });
  expect(result).toMatchObject({
    status: "blocked",
    stage: "prerequisites",
    reason: expect.stringMatching(/6 verified facts.*--max-atoms 5/),
  });
  expect(stages).toEqual(["prerequisites"]);
  expect(files.has("01-prerequisites.json")).toBe(true);
  expect(files.has("research-input")).toBe(false);
  expect((await run({ through: "coverage", maxAtoms: 6 })).stages).toContain("research");
  expect((await run({ through: "research", maxAtoms: 0 })).stages).toContain("research");
});

it("can skip planning without changing prior requests or recordings", async () => {
  const { files, asked, stages } = await run({ through: "research", prerequisites: "assume" });
  expect(stages).toEqual(["research"]);
  expect(asked).toHaveLength(0);
  expect(files.has("01-prerequisites.json")).toBe(false);
  expect(files.get("research-input")).toMatchObject({ objectives: original });
  expect(files.get("research-brief")).not.toContain("Assume no technical background");
  const stopped = await run({ through: "scope" });
  expect(stopped.asked).toHaveLength(0);
});
