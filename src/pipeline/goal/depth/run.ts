import { meter } from "../../atoms/deps.ts";
import type { AtomBrief } from "../../atoms/library.ts";
import type { AtomMapInput } from "../../atoms/map.ts";
import { type DraftMap, extractMap, measureMap } from "../../atoms/mapping/stages.ts";
import { organizeTopicsOf } from "../../organize/course-file.ts";
import { organizeCourse } from "../../organize/organize.ts";
import type { OrganizedCourse } from "../../organize/types.ts";
import { researchAtoms } from "../../research/claims/atom-research.ts";
import type { AtomResearchLimits } from "../../research/claims/atom-types.ts";
import type { ResearchDeps, ResearchRun } from "../../research/session.ts";
import { atomBriefOf } from "../../scoping/scope.ts";
import {
  type GoalOutput,
  type GoalStages,
  graphOf,
  libraryOf,
  type PreparedGoal,
  prepareGoal,
} from "../goal.ts";
import { admit, claimsFor, evidenceRecord, extractionRecord, sourcesFor } from "./admit.ts";
import { holdout, openPages, withhold } from "./holdout.ts";
import { type ClaimIndex, claimIndex, stableOrganization } from "./lineage.ts";
import type { PrerequisiteMode } from "./prerequisites.ts";
import { projectCourse } from "./project.ts";

export const GOAL_STEPS = [
  "scope",
  "prerequisites",
  "research",
  "holdout",
  "atoms",
  "evidence",
  "coverage",
  "course",
] as const;
type Step = (typeof GOAL_STEPS)[number];
export interface DepthOptions extends Partial<AtomResearchLimits> {
  readonly prerequisites?: PrerequisiteMode;
  readonly minPublishers?: number;
  readonly requireBackup?: boolean;
  readonly through: Step;
  readonly maxAtoms?: number;
}

export interface CourseMaterial {
  readonly brief: AtomBrief;
  readonly organized: OrganizedCourse;
  readonly index: ClaimIndex;
}

export type DepthResult =
  | { status: "stopped"; stage: Step }
  | { status: "blocked"; stage: Step; reason: string }
  | { status: "ready"; stage: "course"; courseHash: string; material: CourseMaterial };

interface Context {
  readonly shortClips?: boolean;
  readonly bind?: PreparedGoal["bind"];
  readonly deps: ResearchDeps;
  readonly options: DepthOptions;
  readonly out: GoalOutput;
  readonly step?: (step: Step) => void;
}

function researchRecord(research: ResearchRun) {
  return {
    sources: research.sources.map(
      ({ link, title, tier, publishedAt, fetchedAt, fingerprint, passages }) => ({
        link,
        title,
        tier,
        publishedAt,
        fetchedAt,
        fingerprint,
        passages: passages.length,
        suspect: passages.filter((p) => p.suspect).length,
      }),
    ),
    dropped: research.dropped,
    objectives: research.objectives,
  };
}

async function finish(
  input: AtomMapInput,
  verified: ReturnType<typeof admit>,
  ctx: Context,
): Promise<DepthResult> {
  const { options, deps, out } = ctx;
  ctx.step?.("coverage");
  const metered = meter(deps);
  const {
    coverage,
    superseded,
    answers = [],
  } = await measureMap(input, verified.topics, metered, "fine");
  out.write("03-coverage.json", { coverage, superseded, answers });
  out.log(`coverage: ${coverage.line}`);
  if (
    coverage.objectives.covered !== coverage.objectives.total ||
    coverage.sealed.answerable !== coverage.sealed.inScope ||
    answers.length !== input.sealed.length
  )
    return {
      status: "blocked",
      stage: "coverage",
      reason: "Required objectives or sealed questions lack verified support",
    };
  const topics = organizeTopicsOf(verified.topics, input.library, superseded);
  const bound = await ctx.bind?.(topics);
  if (bound?.status === "blocked")
    return { status: "blocked", stage: "coverage", reason: bound.reason };
  if (options.through === "coverage") return { status: "stopped", stage: "coverage" };
  ctx.step?.("course");
  const index = claimIndex(verified.topics, new Set(superseded.map((s) => s.id)));
  const raw = await organizeCourse(
    { brief: input.brief, topics, ...(bound && { prerequisites: bound.prerequisites }) },
    metered,
  );
  const organized = stableOrganization(raw, index);
  out.write("04-organize.json", organized);
  out.writeText("04-graph.mmd", `${graphOf(organized)}\n`);
  const { file, lineage, plans } = await projectCourse(
    input.brief,
    organized,
    index,
    metered,
    ctx.shortClips,
  );
  out.write("04-lineage.json", lineage);
  out.write("05-plans.json", plans);
  out.write("course.json", file);
  out.log(
    `course: ${file.units.length} units, ${plans.cells.length} scripts planned, ${index.size} verified atoms`,
  );
  return {
    status: "ready",
    stage: "course",
    courseHash: lineage.courseHash,
    material: { brief: input.brief, organized, index },
  };
}

async function followClaims(
  input: AtomMapInput,
  draft: DraftMap,
  sources: ReturnType<typeof sourcesFor>,
  ctx: Context,
): Promise<DepthResult> {
  const { out, options, deps } = ctx;
  const claims = claimsFor(draft.topics);
  out.write("03-atoms.json", extractionRecord(draft));
  out.log(`atoms: ${claims.length} reviewable claims from ${draft.topics.length} topics`);
  if (!claims.length)
    return { status: "blocked", stage: "atoms", reason: "No public claim passed extraction" };
  if (options.through === "atoms") return { status: "stopped", stage: "atoms" };
  if (options.maxAtoms !== undefined && claims.length > options.maxAtoms)
    return {
      status: "blocked",
      stage: "atoms",
      reason: `Reviewing ${claims.length} claims exceeds --max-atoms ${options.maxAtoms}`,
    };
  const { minPublishers } = options;
  ctx.step?.("evidence");
  const evidence = await researchAtoms(
    { brief: input.brief, library: draft.library, sources, claims, limits: options },
    deps,
  );
  const verified = admit(draft.topics, evidence, minPublishers, options.requireBackup);
  const record = evidenceRecord(evidence, verified);
  out.write("03-evidence.json", record);
  out.log(
    `evidence: ${verified.accepted.size}/${claims.length} admitted, ${record.summary.belowMinimum} below the publisher threshold, ${record.summary.survivesAnySingleLoss} tolerate a publisher loss, ${record.summary.contradicted} contradicted, ${record.summary.insufficient} insufficient`,
  );
  if (!verified.accepted.size)
    return {
      status: "blocked",
      stage: "evidence",
      reason: `No claim passed all checks with ${verified.minPublishers} eligible publisher domains${options.requireBackup ? " after a publisher loss" : ""}`,
    };
  if (options.through === "evidence") return { status: "stopped", stage: "evidence" };
  return finish({ ...input, library: draft.library }, verified, ctx);
}

export async function deepFromResearch(
  brief: AtomBrief,
  research: ResearchRun,
  ctx: Context,
): Promise<DepthResult> {
  const { out, options, deps } = ctx;
  const sources = sourcesFor(research);
  out.write("02-research.json", researchRecord(research));
  out.log(`research: ${sources.size} sources, ${research.dropped.length} dropped`);
  if (!sources.size)
    return { status: "blocked", stage: "research", reason: "No sources to atomize" };
  if (options.through === "research") return { status: "stopped", stage: "research" };
  const raw = libraryOf(research);
  const passages = raw.passages.filter(
    (p) => !sources.get(p.sourceId)?.suspectPassageIds?.has(p.id),
  );
  if (!passages.length)
    return { status: "blocked", stage: "research", reason: "No admissible passage remains" };
  ctx.step?.("holdout");
  const test = await holdout(brief, research, meter(deps));
  out.write("02-holdout.json", test);
  out.log(`holdout: ${test.line}`);
  if (!test.items.length || test.missing.length)
    return {
      status: "blocked",
      stage: "holdout",
      reason: "Every objective needs an independent question",
    };
  if (options.through === "holdout") return { status: "stopped", stage: "holdout" };
  const library = withhold({ ...raw, passages }, test);
  if (!library.passages.length)
    return {
      status: "blocked",
      stage: "holdout",
      reason: "No open material remains after holding out the assessment",
    };
  const sealed = test.items.map(({ id, label, text }) => ({ id, label, text }));
  const input = { brief, library, sealed };
  ctx.step?.("atoms");
  const draft = await extractMap(input, meter(deps), "fine");
  return followClaims(input, draft, sources, {
    ...ctx,
    deps: { ...deps, readPage: openPages(deps.readPage, sealed) },
  });
}

export async function deepGoal(
  goal: string,
  stages: Pick<GoalStages, "scope" | "research">,
  ctx: Context,
): Promise<DepthResult> {
  const scoped = await stages.scope(goal);
  ctx.out.write("01-scope.json", scoped);
  ctx.out.log(`scoping: ${scoped.status}`);
  if (!scoped.brief || scoped.status !== "complete")
    return { status: "blocked", stage: "scope", reason: scoped.message };
  if (ctx.options.through === "scope") return { status: "stopped", stage: "scope" };
  const teach = ctx.options.prerequisites !== "assume";
  if (teach) ctx.step?.("prerequisites");
  const {
    brief,
    bind,
    minimumAtoms = 0,
  } = await prepareGoal(
    atomBriefOf(scoped.brief, scoped.outline),
    ctx.out,
    teach ? meter(ctx.deps) : undefined,
  );
  if (ctx.options.through === "prerequisites") return { status: "stopped", stage: "prerequisites" };
  const { maxAtoms, through } = ctx.options;
  if (
    maxAtoms !== undefined &&
    minimumAtoms > maxAtoms &&
    (through === "coverage" || through === "course")
  )
    return {
      status: "blocked",
      stage: "prerequisites",
      reason: `The prerequisite plan needs at least ${minimumAtoms} verified facts, exceeding --max-atoms ${maxAtoms}`,
    };
  ctx.step?.("research");
  return deepFromResearch(brief, await stages.research(brief), { ...ctx, bind });
}
