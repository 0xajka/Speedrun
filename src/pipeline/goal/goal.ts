import type { Metered } from "../atoms/deps.ts";
import type { AtomBrief, Library } from "../atoms/library.ts";
import { buildLibrary } from "../atoms/library.ts";
import type { AtomMapRun } from "../atoms/map.ts";
import { courseFileOf, organizeTopicsOf } from "../organize/course-file.ts";
import type { OrganizedCourse, OrganizeInput, OrganizeTopic } from "../organize/types.ts";
import type { ResearchRun } from "../research/session.ts";
import { atomBriefOf, type ScopeDraft } from "../scoping/scope.ts";
import { bindPrerequisites } from "./depth/bind-prerequisites.ts";
import { planPrerequisites } from "./depth/prerequisites.ts";

export interface GoalStages {
  readonly scope: (goal: string) => Promise<ScopeDraft>;
  readonly research: (brief: AtomBrief) => Promise<ResearchRun>;
  readonly atomMap: (brief: AtomBrief, library: Library) => Promise<AtomMapRun>;
  readonly organize: (input: OrganizeInput) => Promise<OrganizedCourse>;
}

export interface GoalOutput {
  readonly write: (name: string, value: unknown) => void;
  readonly writeText: (name: string, text: string) => void;
  readonly log: (line: string) => void;
}

export function libraryOf(research: ResearchRun): Library {
  const id = (...parts: string[]) => parts.join("#");
  return buildLibrary(
    research.sources.map((source) => ({
      id: id(source.link),
      origin: "web" as const,
      link: source.link,
      title: source.title,
      tier: source.tier,
      publishedAt: source.publishedAt,
    })),
    research.sources.flatMap((source) =>
      source.passages.map((passage, position) => ({
        id: id(source.link, String(position)),
        sourceId: id(source.link),
        position,
        text: passage.text,
        embedding: passage.embedding,
      })),
    ),
    new Set(),
  );
}

function graphLabel(value: string) {
  return value
    .replace(/[\p{Cc}\p{Bidi_Control}\u2028\u2029]+/gu, " ")
    .replaceAll('"', "'")
    .replace(/[<>&#%`]/gu, (symbol) => `#${symbol.charCodeAt(0)};`);
}

export function graphOf(course: OrganizedCourse): string {
  const label = new Map(course.order.map((id, index) => [id, `T${index + 1}`]));
  const byId = new Map(course.topics.map((topic) => [topic.id, topic]));
  const nodes = course.order.map(
    (id) => `  ${label.get(id)}["${label.get(id)} ${graphLabel(byId.get(id)?.name ?? "")}"]`,
  );
  const edges = course.needs.map(
    (need) => `  ${label.get(need.needs)} ${need.hard ? "-->" : "-.->"} ${label.get(need.topic)}`,
  );
  return ["flowchart TD", ...nodes, ...edges].join("\n");
}

const outlineSize = (draft: ScopeDraft) =>
  draft.outline.reduce((sum, unit) => sum + unit.topics.length, 0);

export async function prepareGoal(brief: AtomBrief, out: GoalOutput, planner?: Metered) {
  if (!planner) return { brief };
  const plan = await planPrerequisites(brief, planner);
  const added = plan.objectives.length - brief.objectives.length;
  out.write("01-prerequisites.json", plan);
  out.log(`prerequisites: ${added} added, ${plan.edges.length} direct dependencies`);
  return {
    brief: { ...brief, objectives: plan.objectives, teachPrerequisites: true },
    minimumAtoms: new Set(plan.edges.flatMap(({ objective, needs }) => [objective, needs])).size,
    async bind(topics: readonly OrganizeTopic[]) {
      const result = await bindPrerequisites(plan, topics, planner);
      out.write("03-prerequisites.json", result);
      return result;
    },
  };
}

export type PreparedGoal = Awaited<ReturnType<typeof prepareGoal>>;

async function tree({ brief, bind }: PreparedGoal, stages: GoalStages, out: GoalOutput) {
  const research = await stages.research(brief);
  out.write("02-research.json", {
    sources: research.sources.map((s) => ({
      link: s.link,
      tier: s.tier,
      passages: s.passages.length,
    })),
    dropped: research.dropped,
    objectives: research.objectives.map((o) => ({ name: o.objective.name, status: o.status })),
  });
  out.log(`research: ${research.sources.length} sources kept, ${research.dropped.length} dropped`);
  const library = libraryOf(research);
  const atoms = await stages.atomMap(brief, library);
  out.write("03-atoms.json", {
    topics: atoms.topics.map((t) => ({
      name: t.draft.name,
      atoms: t.atoms.length,
      heldOut: t.made.heldOut,
    })),
    dropped: atoms.topicMap.dropped,
    coverage: atoms.coverage.coverage,
  });
  out.log(`atom map: ${atoms.topics.length} topics, ${atoms.topicMap.dropped.length} dropped`);
  const topics = organizeTopicsOf(atoms.topics, atoms.library, atoms.coverage.superseded);
  const bound = await bind?.(topics);
  if (bound?.status === "blocked") {
    out.log(`prerequisites: ${bound.reason}`);
    return null;
  }
  return stages.organize({ brief, topics, ...(bound && { prerequisites: bound.prerequisites }) });
}

export async function courseFromGoal(
  goal: string,
  stages: GoalStages,
  out: GoalOutput,
  planner?: Metered,
): Promise<OrganizedCourse | null> {
  const scoped = await stages.scope(goal);
  out.write("01-scope.json", scoped);
  if (scoped.brief === null) {
    out.log(`scoping: ${scoped.status}: ${scoped.message}`);
    return null;
  }
  out.log(`scoping: ${scoped.status}; outline ${outlineSize(scoped)} topics; ${scoped.message}`);
  const goalPlan = await prepareGoal(atomBriefOf(scoped.brief, scoped.outline), out, planner);
  const organized = await tree(goalPlan, stages, out);
  if (!organized) return null;
  out.write("04-organize.json", organized);
  out.writeText("04-graph.mmd", `${graphOf(organized)}\n`);
  out.write("course.json", courseFileOf(scoped.brief.goal, "GOAL", organized));
  out.log(
    `organize: ${organized.order.length} topics (outline asked ${outlineSize(scoped)}) in ${organized.units.length} units`,
  );
  return organized;
}
