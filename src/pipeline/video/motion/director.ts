import { z } from "zod";
import { askAgent } from "../../atoms/ask.ts";
import {
  type AtomDeps,
  checkerCompany,
  type Metered,
  meter,
  writerCompany,
} from "../../atoms/deps.ts";
import { PromptBlock } from "../../atoms/prompt.ts";
import { toolFor } from "../../atoms/records.ts";
import type { ModelRunner } from "../../model/types.ts";
import type { ModelFor } from "../../models.ts";
import { mapPool } from "../../run/pool.ts";
import { compileStoryboard, shotBrief } from "./storyboard.ts";
import {
  diagramShots,
  type Narration,
  type ShotSheet,
  shotsSchema,
  storyboardSchema,
} from "./timeline.ts";

const verdict = z.strictObject({
  reviews: z
    .array(
      z.strictObject({
        shot: z.number().int().positive(),
        result: z.enum(["approve", "repair"]),
        note: z.string().trim().min(1).max(480),
      }),
    )
    .min(1)
    .max(96),
});
type Review = z.infer<typeof verdict>;
const planTool = toolFor("plan_shots", "Map a script and its atoms to timed graphics", shotsSchema);
const diagramTool = toolFor(
  "plan_shots",
  "Build word-timed diagrams from the narrated facts",
  diagramShots,
);
type Direction = "detailed" | "academic";
const checkTool = toolFor(
  "check_shots",
  "Check every graphic against the named atoms and narration",
  verdict,
);
const data = (value: unknown) => PromptBlock.fenced("course", JSON.stringify(value));

function partOf(n: Narration, sheet: ShotSheet) {
  return { id: n.cell.id, fingerprint: n.fingerprint, shots: sheet.shots };
}

function invalidSheet(n: Narration, sheet: ShotSheet) {
  try {
    compileStoryboard([n], { format: "motion-storyboard-v1", parts: [partOf(n, sheet)] });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Invalid shot sheet";
  }
}

function checkAll(review: Review, count: number) {
  return review.reviews.length === count && review.reviews.every((r, i) => r.shot === i + 1)
    ? null
    : "Review each shot exactly once in order";
}

type ReviewPort = Pick<Metered, "modelFor" | "llm" | "signal">;
interface Session {
  readonly driver: "session";
  readonly call: ModelRunner;
  readonly model: ModelFor;
}

async function propose(n: Narration, m: ReviewPort, revision: Revision | null, style: Direction) {
  const academic = style === "academic";
  return askAgent<ShotSheet>(m, {
    agent: "scriptWriter",
    prompt: academic ? "atom-diagram-v1.md" : "atom-storyboard-v1.md",
    values: { material: data(shotBrief(n)), revision: data(revision) },
    tool: academic ? diagramTool : planTool,
    record: academic ? diagramShots : shotsSchema,
    retryFeedback: true,
    label: revision ? "revise motion" : "direct motion",
    maxTokens: 6400,
    validate: (sheet) => invalidSheet(n, sheet),
  });
}

async function judge(n: Narration, m: ReviewPort, sheet: ShotSheet) {
  return askAgent(m, {
    agent: "scriptAccuracyJudge",
    prompt: "atom-storyboard-check-v1.md",
    values: { material: data(shotBrief(n)), sheet: data(sheet) },
    tool: checkTool,
    record: verdict,
    retryFeedback: true,
    label: "check motion",
    maxTokens: 4600,
    validate: (review) => checkAll(review, sheet.shots.length),
  });
}

interface Revision {
  sheet: ShotSheet;
  findings: Review["reviews"];
}

async function direct(n: Narration, m: Metered | ReviewPort, style: Direction) {
  let revision: Revision | null = null;
  const attempts = [];
  for (let round = 1; round <= 2; round++) {
    const draft = await propose(n, m, revision, style);
    const madeBy = "driver" in m ? writerCompany(draft.model) : null;
    const review = await judge(n, m, draft.value);
    const checkedBy = "driver" in m ? checkerCompany(m, "scriptAccuracyJudge", review.model) : null;
    if (madeBy && madeBy === checkedBy)
      throw new Error("directMotion: writer cannot approve its own storyboard");
    const { reviews } = review.value;
    const findings = reviews.filter((r) => r.result === "repair");
    attempts.push({
      round,
      madeBy,
      checkedBy,
      writerModel: draft.model,
      checkerModel: review.model,
      reviews,
    });
    if (!findings.length) return { part: partOf(n, draft.value), attempts };
    revision = { sheet: draft.value, findings };
  }
  const failures = revision?.findings.map((r) => `shot ${r.shot}: ${r.note}`).join(", ");
  throw new Error(`directMotion: blocked ${n.cell.id} after revision: ${failures}`);
}

export async function directMotion(
  narrations: readonly Narration[],
  deps: AtomDeps | Session,
  concurrency = 2,
  style: Direction = "detailed",
) {
  if (!narrations.length || new Set(narrations.map((n) => n.cell.id)).size !== narrations.length)
    throw new Error("directMotion: expected distinct scripts");
  const outcomes = await mapPool(narrations, concurrency, async (n) => {
    if (deps.driver === "session") {
      const result = await direct(n, { llm: deps.call, modelFor: deps.model }, style);
      return { ...result, costs: [] };
    }
    const m = meter(deps);
    const result = await direct(n, m, style);
    return { ...result, costs: m.costs };
  });
  const board = storyboardSchema.parse({
    format: "motion-storyboard-v1",
    parts: outcomes.map((o) => o.part),
  });
  const reviews = outcomes.map(({ part, attempts }) => ({
    id: part.id,
    fingerprint: part.fingerprint,
    attempts,
  }));
  return { board, reviews, costs: outcomes.flatMap((o) => o.costs) };
}
