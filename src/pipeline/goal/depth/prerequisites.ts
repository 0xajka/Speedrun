import { z } from "zod";
import { askAgent } from "../../atoms/ask.ts";
import type { Metered } from "../../atoms/deps.ts";
import type { AtomBrief, Objective } from "../../atoms/library.ts";
import { toolFor } from "../../atoms/records.ts";
import { briefBlock, objectivesBlock } from "../../atoms/render.ts";

export const prerequisiteMode = z.enum(["teach", "assume"]);
export type PrerequisiteMode = z.infer<typeof prerequisiteMode>;

const label = z.string().regex(/^o[1-9]\d{0,5}$/u);
const text = z.string().trim().min(1).max(320);
const edge = z.strictObject({ objective: label, needs: label, reason: text });
const root = z.strictObject({ objective: label, startingPoint: text });
const record = z.strictObject({
  foundations: z.array(z.strictObject({ label, unit: text, name: text })).max(48),
  roots: z.array(root).min(1),
  edges: z.array(edge),
});
const tool = toolFor(
  "prerequisites",
  "Direct learning dependencies and their starting points",
  record,
);
type Proposal = z.infer<typeof record>;

export interface PrerequisitePlan {
  readonly format: "prerequisite-plan-v1";
  readonly objectives: readonly Objective[];
  readonly roots: readonly z.infer<typeof root>[];
  readonly edges: readonly z.infer<typeof edge>[];
}

const key = (name: string) => name.normalize("NFKC").toLowerCase().replace(/\s+/gu, " ").trim();

function graphFor(original: readonly Objective[], proposal: Proposal) {
  const objectives = new Map(original.map((o) => [o.label, o]));
  const names = new Set(original.map((o) => key(o.name)));
  for (const added of proposal.foundations) {
    if (objectives.has(added.label) || names.has(key(added.name)))
      throw new Error(`Duplicate prerequisite ${added.label} or name`);
    objectives.set(added.label, added);
    names.add(key(added.name));
  }
  const parents = new Map([...objectives.keys()].map((id) => [id, new Set<string>()]));
  for (const { objective, needs } of proposal.edges) {
    const direct = parents.get(objective);
    if (!direct || !objectives.has(needs))
      throw new Error("Unknown objective in prerequisite edge");
    if (direct.has(needs)) throw new Error(`Repeated prerequisite ${objective} requires ${needs}`);
    direct.add(needs);
  }
  const roots = new Set(proposal.roots.map((item) => item.objective));
  if (roots.size !== proposal.roots.length || [...roots].some((id) => !objectives.has(id)))
    throw new Error("Unknown or repeated starting point");
  for (const [id, direct] of parents) {
    if (roots.has(id) !== (direct.size === 0))
      throw new Error(`Give ${id} either direct prerequisites or an everyday starting point`);
  }
  return { objectives, parents };
}

export function prerequisitePlan(
  original: readonly Objective[],
  proposal: Proposal,
): PrerequisitePlan {
  const { objectives, parents } = graphFor(original, proposal);
  const visiting = new Set<string>();
  const ordered = new Map<string, Objective>();
  function visit(id: string) {
    if (ordered.has(id)) return;
    if (visiting.has(id)) throw new Error(`Circular prerequisite through ${id}`);
    const objective = objectives.get(id);
    if (!objective) throw new Error(`Missing objective ${id}`);
    visiting.add(id);
    for (const need of parents.get(id) ?? []) visit(need);
    visiting.delete(id);
    ordered.set(id, objective);
  }
  for (const objective of original) visit(objective.label);
  if (ordered.size !== objectives.size) throw new Error("An added prerequisite serves no goal");
  return {
    format: "prerequisite-plan-v1",
    objectives: [...ordered.values()],
    roots: proposal.roots,
    edges: proposal.edges,
  };
}

export async function planPrerequisites(brief: AtomBrief, meter: Metered) {
  const { value } = await askAgent(meter, {
    agent: "topicMapper",
    liveOnly: true,
    prompt: "prerequisites-v1.md",
    values: { brief: briefBlock(brief), outline: objectivesBlock(brief.objectives) },
    tool,
    record,
    label: "prerequisite planning",
    maxTokens: 10000,
    retryFeedback: true,
    validate: (proposal) => {
      try {
        prerequisitePlan(brief.objectives, proposal);
        return null;
      } catch (error) {
        return error instanceof Error ? error.message : "Invalid prerequisite plan";
      }
    },
  });
  return prerequisitePlan(brief.objectives, value);
}
