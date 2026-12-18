import { z } from "zod";
import { LOCKED, type ScriptFormat } from "../config.ts";
import { gateResult } from "../gates/gate-result.ts";
import { callStructured } from "../llm/structured.ts";
import type { ModelRunner } from "../model/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";
import type { ConceptFacts, JudgeCell } from "./context.ts";
import { reviewPrompt, reviewTool } from "./review.ts";
import { plannedPartnerOf, wmConceptJson } from "./wm-concept.ts";
import { allowOneComparison } from "./wm-exception.ts";

interface WorkingMemoryInput {
  cell: JudgeCell;
  concept: ConceptFacts;
  script: string;
  model: string;
  taught?: readonly string[];
  wordCount: number;
}

const element = z.strictObject({
  novel: z.boolean().describe("Whether this information must be acquired in this explanation."),
  reason: z.string(),
  text: z.string().describe("Brief quotation identifying the idea in the narration."),
});
const report = z.strictObject({
  note: z.string(),
  deferrals: z.string().array().describe("Material to defer, in order of preference."),
  simultaneousIdeas: z.number().int().min(0),
  elements: element.array(),
});
const tool = reviewTool(
  "report_element_load",
  "Account for the ideas a novice must combine at once.",
  report,
);

function prior(known: readonly string[] | undefined) {
  if (known === undefined) return promptText`Assume no prior course knowledge.`;
  if (!known.length)
    return promptText`No earlier topic passed review. Count unfamiliar material here.`;
  return promptText`Previously cleared names. Count newly introduced properties separately.
${wrapUntrusted("course", JSON.stringify(known))}`;
}

export function wmPrompt({ script, taught, wordCount, cell, concept }: WorkingMemoryInput) {
  return reviewPrompt("memory", {
    learnerBackground: prior(taught),
    skillRecord: wmConceptJson(concept, cell, wordCount),
    spokenDraft: wrapUntrusted("lesson-text", script),
  });
}

function decision(input: WorkingMemoryInput, payload: unknown) {
  const { simultaneousIdeas: count, note, elements, deferrals: cuts } = report.parse(payload);
  const { cell, wordCount } = input;
  const cap = LOCKED.maxNovelElements;
  const within = count <= cap;
  const outcome = gateResult(
    "workingMemory",
    within,
    `${count} new units to combine, budget ${cap}. ${note}`,
    within ? [] : cuts,
  );
  const term = plannedPartnerOf(cell);
  return allowOneComparison(
    outcome,
    { count, elements },
    {
      cap,
      wordCount,
      kind: cell.kind,
      assignedComparisons: term ? [term] : [],
      permittedComparisons: cell.kind === "topic" ? (cell.comparisonTerms ?? []) : [],
    },
  );
}

export function runWorkingMemoryJudge(
  llm: ModelRunner,
  input: WorkingMemoryInput,
  _format: ScriptFormat = "course",
) {
  return callStructured(llm, {
    ...wmPrompt(input),
    agent: "scriptJudge",
    model: input.model,
    label: "weigh interacting ideas",
    tool,
    parse: (payload) => decision(input, payload),
  });
}
