import { z } from "zod";
import type { ScriptFormat } from "../config.ts";
import { gateResult } from "../gates/gate-result.ts";
import type { GateResult } from "../gates/types.ts";
import { callStructured } from "../llm/structured.ts";
import type { ModelRunner } from "../model/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";
import { type Checker, checkedByOf, refuseOwnCompany, type Writer } from "./company.ts";
import { concernFields, highestImpact, reviewRationale } from "./qa-issues.ts";
import { reviewPrompt, reviewTool } from "./review.ts";

interface Materials {
  sourceContent: string | null;
  workedExample: string | null;
  script: string;
}

interface ClaimAssessment extends Materials {
  model: string;
  writer: Writer;
}

export interface AccuracyVerdict {
  gate: GateResult;
  checkedBy: Checker;
}

const finding = z.strictObject({
  category: z.enum(["case-fact-error", "unverified-assertion", "lost-condition"]),
  ...concernFields,
  correction: z.string().optional().describe("Explain precisely which fact must change."),
});

const observations = z.strictObject({ rationale: reviewRationale, concerns: finding.array() });
const decision = observations
  .extend({ pass: z.boolean() })
  .refine(
    ({ pass, concerns }) => pass || concerns.length > 0,
    "A negative decision must identify a claim.",
  );
const action = "assess_narrated_claims";
const templates = {
  course: reviewTool(
    action,
    "Give an explicit verdict on the claims and record any supporting findings.",
    decision,
  ),
  "short-video": reviewTool(
    action,
    "Report the concerns to be scored by the clip evaluator.",
    observations,
  ),
};

function grade(report: z.infer<typeof observations> | z.infer<typeof decision>) {
  const { concerns } = report;
  const risk = highestImpact(concerns);
  const evidence = concerns.slice(0, 8).map((row) => `${row.category}: ${row.explanation}`);
  if ("pass" in report) {
    const status = report.pass ? "pass" : "fail";
    return gateResult("accuracy", report.pass, `accuracy=${status} (${risk})`, evidence);
  }
  const low = risk === "low";
  const state = !concerns.length ? "pass" : risk === "high" ? "fail" : "warn";
  const count = low && concerns.length ? `, minor concerns: ${concerns.length}` : "";
  return gateResult(
    "accuracy",
    low && concerns.length < 3,
    `accuracy=${state} (${risk}${count})`,
    evidence,
  );
}

export function accuracyPrompt(
  { sourceContent, workedExample, script }: Materials,
  format: ScriptFormat = "course",
) {
  const demo = workedExample?.trim();
  const prompt = reviewPrompt("claims", {
    spokenDraft: wrapUntrusted("lesson-text", script),
    demonstration: demo
      ? wrapUntrusted("lesson-text", demo)
      : promptText`Check all illustrations directly in the narration. None was assigned separately.`,
    evidencePacket:
      sourceContent === null
        ? promptText`No separate evidence was provided. Use reliable subject knowledge.`
        : wrapUntrusted("passage", sourceContent),
  });
  const policy =
    format === "course"
      ? "Include pass. Set it false for false, misleading or insufficiently supported claims and identify the problem. Otherwise set it true."
      : "List all concerns. The application uses their number and impact to score the clip.";
  return { ...prompt, system: `${prompt.system}\n\n${policy}` };
}

export async function runAccuracyJudge(
  llm: ModelRunner,
  input: ClaimAssessment,
  format: ScriptFormat = "course",
): Promise<AccuracyVerdict> {
  const { writer, model } = input;
  refuseOwnCompany(writer, model);
  let responder = model;
  const track: ModelRunner = async (request) => {
    const reply = await llm(request);
    responder = reply.model;
    return reply;
  };
  const payload = format === "course" ? decision : observations;
  const gate = await callStructured(track, {
    ...accuracyPrompt(input, format),
    model,
    agent: "scriptAccuracyJudge",
    label: "verify narrated claims",
    tool: templates[format],
    parse: (raw) => grade(payload.parse(raw)),
  });
  return { gate, checkedBy: checkedByOf(model, responder) };
}
