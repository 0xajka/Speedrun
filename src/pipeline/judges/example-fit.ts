import { z } from "zod";
import type { ScriptFormat } from "../config.ts";
import { gateResult } from "../gates/gate-result.ts";
import type { GateResult } from "../gates/types.ts";
import { callStructured } from "../llm/structured.ts";
import type { ModelRunner } from "../model/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";
import { concernFields, highestImpact, reviewRationale } from "./qa-issues.ts";
import { reviewPrompt, reviewTool } from "./review.ts";

interface CaseSelectionRequest {
  model: string;
  sourceContent: string | null;
  script: string;
  examples: string[];
}

const choice = z.strictObject({
  category: z.enum(["avoidable-distress", "wrong-relationship"]),
  gentlerCase: z
    .string()
    .optional()
    .describe("Identify an equally instructive, less distressing case from the packet."),
  ...concernFields,
});
const selection = z.strictObject({ rationale: reviewRationale, concerns: choice.array() });
const tool = reviewTool(
  "review_example_choice",
  "Identify misplaced demonstrations or avoidable distractions.",
  selection,
);

export const EXAMPLE_FIT_SKIPPED: GateResult = gateResult(
  "exampleFit",
  true,
  "No source cases available for comparison.",
);

function reason({ category, explanation, gentlerCase }: z.infer<typeof choice>) {
  const text = `${category}: ${explanation}`;
  return gentlerCase ? `${text} (alternative case: ${gentlerCase})` : text;
}

function assess(payload: unknown) {
  const { concerns, rationale: note } = selection.parse(payload);
  const risk = highestImpact(concerns);
  const label = { high: "fail", medium: "warn", low: "pass" }[risk];
  const summary = `example-fit=${label} (${risk}) — ${note}`;
  return gateResult("exampleFit", risk === "low", summary, concerns.slice(0, 4).map(reason));
}

export function exampleFitPrompt(input: CaseSelectionRequest & { sourceContent: string }) {
  const list = input.examples.map((label) => `- ${label}`).join("\n");
  return reviewPrompt("case-selection", {
    namedCases: list
      ? wrapUntrusted("lesson-text", list)
      : promptText`No example labels were submitted.`,
    spokenDraft: wrapUntrusted("lesson-text", input.script),
    evidencePacket: wrapUntrusted("passage", input.sourceContent),
  });
}

export async function runExampleFitJudge(
  llm: ModelRunner,
  input: CaseSelectionRequest,
  _format: ScriptFormat = "course",
): Promise<GateResult> {
  const { sourceContent, model } = input;
  if (sourceContent === null) return EXAMPLE_FIT_SKIPPED;
  return callStructured(llm, {
    ...exampleFitPrompt({ ...input, sourceContent }),
    model,
    agent: "scriptJudge",
    label: "check case alignment",
    tool,
    parse: assess,
  });
}
