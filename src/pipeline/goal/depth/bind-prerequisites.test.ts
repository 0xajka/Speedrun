import { expect, it } from "vitest";
import { scriptedDeps } from "../../atoms/fixtures/scripted.ts";
import type { OrganizeAtom, OrganizeTopic } from "../../organize/types.ts";
import { bindPrerequisites } from "./bind-prerequisites.ts";
import type { PrerequisitePlan } from "./prerequisites.ts";

const charge = { label: "o3", name: "Distinguish the signs of electric charge", unit: "Physics" };
const polarity = { label: "o1", name: "Explain bond polarity", unit: "Chemistry" };
const reason = "Opposite partial charges give a polar bond its two ends.";
const plan: PrerequisitePlan = {
  format: "prerequisite-plan-v1",
  objectives: [charge, polarity, { label: "o2", name: "Read a scale", unit: "Measurement" }],
  roots: [
    { objective: "o3", startingPoint: "Compare two signs." },
    { objective: "o2", startingPoint: "Count marks." },
  ],
  edges: [{ objective: "o1", needs: "o3", reason }],
};

const signs: OrganizeAtom = {
  id: "verified-signs",
  kind: "fact",
  statement: "Electric charge can be positive or negative.",
  notation: false,
};
const bond: OrganizeAtom = {
  id: "verified-bond",
  kind: "relation",
  statement: "Unequal electron sharing in a polar bond creates opposite partial charges.",
  notation: false,
};
const topic: OrganizeTopic = {
  id: "topic",
  name: "Molecules",
  learnerCan: "Identify substances",
  type: "concept",
  otherNames: [],
  sourceRank: 0,
  atoms: [
    { ...signs, id: "wrong", kind: "misconception", statement: "All charges are positive." },
    bond,
    { ...signs, id: "sample", kind: "example", statement: "Water has polar bonds." },
    { ...signs, id: "boundary", kind: "limit", statement: "Polar bonds can cancel in a molecule." },
    signs,
  ],
};
const dependent = { objective: "o1", atom: "a1" };
const foundation = { objective: "o3", atom: "a2" };

it("binds charge before polarity by verified fact even inside one topic", async () => {
  const { metered, asked } = scriptedDeps(() => ({
    record: { bindings: [dependent, foundation] },
  }));
  const result = await bindPrerequisites(plan, [topic], metered);
  expect(result).toEqual({
    status: "ready",
    bindings: [
      { objective: "o3", atom: signs.id },
      { objective: "o1", atom: bond.id },
    ],
    prerequisites: [{ atom: bond.id, needs: signs.id, reason }],
  });
  expect(asked).toMatchObject([
    { agent: "coverageExaminer", tool: { name: "prerequisite_bindings" } },
  ]);
  expect(metered.costs).toHaveLength(1);
  const prompt = asked[0]?.user ?? "";
  const trusted = prompt.replace(/^<untrusted-([a-f0-9]{24})>\n[\s\S]*?\n<\/untrusted-\1>$/gmu, "");
  for (const field of [charge.name, polarity.name, reason, signs.statement, bond.statement]) {
    expect(prompt).toContain(field);
    expect(trusted).not.toContain(field);
  }
  for (const field of [
    topic.name,
    signs.id,
    bond.id,
    "All charges are positive.",
    "Water has polar bonds.",
    "Polar bonds can cancel in a molecule.",
    "Read a scale",
  ]) {
    expect(prompt).not.toContain(field);
  }
});

it("reports an absent or ambiguous foundation even if a dependent fact mentions it", async () => {
  const { metered, asked } = scriptedDeps(() => ({
    record: { bindings: [dependent, { objective: "o3", atom: null }] },
  }));
  const unrelated = { ...signs, statement: "Ice floats on water." };
  const result = await bindPrerequisites(plan, [{ ...topic, atoms: [bond, unrelated] }], metered);
  expect(result).toMatchObject({
    status: "blocked",
    reason: expect.stringContaining("o3"),
    bindings: [
      { objective: "o3", atom: null },
      { objective: "o1", atom: bond.id },
    ],
  });
  expect(asked).toHaveLength(1);
});

it("reuses one verified foundation across two dependent ideas in one examination", async () => {
  const attraction = { label: "o4", name: "Predict attraction", unit: "Physics" };
  const force = {
    ...signs,
    id: "verified-force",
    statement: "Oppositely charged particles attract.",
  };
  const interaction = { objective: "o4", needs: "o3", reason: "Compare the signs." };
  const shared = {
    ...plan,
    objectives: [...plan.objectives, attraction],
    edges: [...plan.edges, interaction],
  };
  const { metered, asked } = scriptedDeps(() => ({
    record: { bindings: [foundation, { objective: "o4", atom: "a3" }, dependent] },
  }));
  const result = await bindPrerequisites(
    shared,
    [topic, { ...topic, id: "forces", atoms: [force] }],
    metered,
  );
  expect(result).toMatchObject({
    status: "ready",
    prerequisites: [
      { atom: bond.id, needs: signs.id, reason },
      { atom: force.id, needs: signs.id, reason: interaction.reason },
    ],
  });
  expect(asked).toHaveLength(1);
});

it.each([
  ["omitted objective", [dependent]],
  ["repeated objective", [dependent, dependent, foundation]],
  ["unrequested objective", [dependent, { objective: "o2", atom: "a2" }]],
  ["reused fact", [dependent, { objective: "o3", atom: "a1" }]],
  ["unknown fact", [dependent, { objective: "o3", atom: "a7" }]],
  ["raw fact ID", [dependent, { objective: "o3", atom: signs.id }]],
  ["ambiguous selection", [dependent, { objective: "o3", atom: ["a1", "a2"] }]],
] as const)("blocks a response with %s", async (_, bindings) => {
  const { metered } = scriptedDeps(() => ({ record: { bindings } }));
  const result = await bindPrerequisites(plan, [topic], metered);
  expect(result.status).toBe("blocked");
  expect(result).not.toHaveProperty("prerequisites");
});

it("skips the model if the plan has no dependencies or there are too few grounded facts", async () => {
  const { metered, asked } = scriptedDeps(() => ({ record: {} }));
  const elementary = { ...plan, objectives: [charge], edges: [], roots: plan.roots.slice(0, 1) };
  expect(await bindPrerequisites(elementary, [], metered)).toEqual({
    status: "ready",
    bindings: [],
    prerequisites: [],
  });
  const insufficient = { ...topic, atoms: topic.atoms.filter((a) => a.id !== signs.id) };
  expect((await bindPrerequisites(plan, [insufficient], metered)).status).toBe("blocked");
  expect(asked).toHaveLength(0);
});

it("blocks the same claim under two different IDs", async () => {
  const { metered } = scriptedDeps(() => ({ record: { bindings: [dependent, foundation] } }));
  const copy = { ...bond, id: "copy", statement: bond.statement.replace(" ", "  ") };
  const result = await bindPrerequisites(plan, [{ ...topic, atoms: [bond, copy] }], metered);
  expect(result.status).toBe("blocked");
});

it("rejects unknown objectives, conflicting IDs and oversized evidence before review", async () => {
  const { metered, asked } = scriptedDeps(() => ({
    record: { bindings: [dependent, foundation] },
  }));
  const unknown = { ...plan, objectives: [polarity] };
  expect((await bindPrerequisites(unknown, [topic], metered)).status).toBe("blocked");
  const invalid = {
    ...plan,
    objectives: [{ ...charge, label: "a1" }, polarity],
    edges: [{ objective: "o1", needs: "a1", reason }],
  };
  expect((await bindPrerequisites(invalid, [topic], metered)).status).toBe("blocked");
  for (const fact of [
    { ...signs, id: bond.id },
    { ...signs, statement: signs.statement.repeat(10_000) },
  ]) {
    const result = await bindPrerequisites(plan, [{ ...topic, atoms: [bond, fact] }], metered);
    expect(result.status).toBe("blocked");
  }
  expect(asked).toHaveLength(0);
});

it("blocks a refusal without inventing bindings", async () => {
  const { metered } = scriptedDeps(() => ({ stopReason: "refusal" }));
  const result = await bindPrerequisites(plan, [topic], metered);
  expect(result).toMatchObject({ status: "blocked", bindings: [] });
});
