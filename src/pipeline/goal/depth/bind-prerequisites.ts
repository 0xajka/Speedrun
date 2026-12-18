import { z } from "zod";
import { askAgent, BadRecordError, ModelDeclinedError } from "../../atoms/ask.ts";
import { checkerCompany, type Metered } from "../../atoms/deps.ts";
import { claimKey } from "../../atoms/precision/duplicates.ts";
import { PromptBlock } from "../../atoms/prompt.ts";
import { toolFor } from "../../atoms/records.ts";
import type { AtomPrerequisite, OrganizeAtom, OrganizeTopic } from "../../organize/types.ts";
import type { PrerequisitePlan } from "./prerequisites.ts";

const MAX_INPUT_CHARS = 240_000;
const record = z.strictObject({
  bindings: z.array(z.strictObject({ objective: z.string(), atom: z.string().nullable() })),
});
const tool = toolFor("prerequisite_bindings", "Verified facts that teach each objective", record);
type Binding = z.infer<typeof record>["bindings"][number];
type Grounded = Binding & { atom: string };
type Result =
  | { status: "ready"; prerequisites: AtomPrerequisite[]; bindings: Grounded[] }
  | { status: "blocked"; reason: string; bindings: Binding[] };

function blocked(reason: string, bindings: Binding[] = []): Result {
  return { status: "blocked", reason, bindings };
}

async function examine(plan: string, facts: string, meter: Metered) {
  const { value, model } = await askAgent(meter, {
    agent: "coverageExaminer",
    liveOnly: true,
    prompt: "bind-prerequisites-v1.md",
    values: {
      plan: PromptBlock.fenced("course", plan),
      facts: PromptBlock.fenced("atoms", facts),
    },
    record,
    tool,
    label: "prerequisite binding",
    maxTokens: 4000,
  });
  checkerCompany(meter, "coverageExaminer", model);
  return value.bindings;
}

function resolve(
  { objectives, edges }: Pick<PrerequisitePlan, "objectives" | "edges">,
  facts: ReadonlyMap<string, OrganizeAtom>,
  matches: readonly Binding[],
): Result {
  const selected = new Map(
    matches.map(({ objective, atom }) => [objective, facts.get(atom ?? "")]),
  );
  if (matches.length !== objectives.length || objectives.some(({ label }) => !selected.has(label)))
    return blocked("Each prerequisite objective must appear exactly once");

  const invalid = (reason: string) =>
    blocked(
      reason,
      objectives.map(({ label }) => ({ objective: label, atom: selected.get(label)?.id ?? null })),
    );
  const bindings: Grounded[] = [];
  const used = new Set<string>();
  for (const { label: objective } of objectives) {
    const fact = selected.get(objective);
    if (!fact) return invalid(`No unambiguous verified fact teaches ${objective}`);
    const key = claimKey({ statement: fact.statement });
    if (used.has(key)) return invalid(`The fact for ${objective} was already used`);
    used.add(key);
    bindings.push({ objective, atom: fact.id });
  }
  const prerequisites: AtomPrerequisite[] = [];
  for (const edge of edges) {
    const atom = selected.get(edge.objective)?.id;
    const needs = selected.get(edge.needs)?.id;
    if (!atom || !needs || atom === needs) return blocked("Invalid prerequisite edge", bindings);
    prerequisites.push({ atom, needs, reason: edge.reason });
  }
  return { status: "ready", prerequisites, bindings };
}

export async function bindPrerequisites(
  plan: PrerequisitePlan,
  topics: readonly OrganizeTopic[],
  meter: Metered,
): Promise<Result> {
  const { edges } = plan;
  if (!edges.length) return { status: "ready", prerequisites: [], bindings: [] };
  const required = new Set(edges.flatMap(({ objective, needs }) => [objective, needs]));
  const objectives = plan.objectives.filter(({ label }) => required.has(label));
  if (
    objectives.length !== required.size ||
    new Set(objectives.map((o) => o.label)).size !== required.size ||
    objectives.some((o) => !/^o[1-9]\d*$/u.test(o.label))
  )
    return blocked("Prerequisites require unique, known objective labels");

  const atoms = topics.flatMap((topic) => topic.atoms);
  if (new Set(atoms.map((a) => a.id)).size !== atoms.length || atoms.some((a) => !a.id.trim()))
    return blocked("Prerequisite facts need unique verified IDs");
  const facts = atoms.filter(
    (a) => a.statement.trim() && ["definition", "fact", "relation", "step"].includes(a.kind),
  );
  if (facts.length < required.size)
    return blocked(
      `Only ${facts.length} verified facts for ${required.size} prerequisite objectives`,
    );
  const labels = new Map(facts.map((a, i) => [`a${i + 1}`, a]));
  const graph = { objectives, edges };
  const input = JSON.stringify(graph);
  const statements = JSON.stringify(
    Object.fromEntries([...labels].map(([k, a]) => [k, a.statement])),
  );
  if (input.length + statements.length > MAX_INPUT_CHARS)
    return blocked("The prerequisite graph and facts exceed the binding input limit");

  try {
    const matches = await examine(input, statements, meter);
    return resolve(graph, labels, matches);
  } catch (error) {
    if (error instanceof BadRecordError || error instanceof ModelDeclinedError)
      return blocked("The coverage examiner did not return valid prerequisite bindings");
    throw error;
  }
}
