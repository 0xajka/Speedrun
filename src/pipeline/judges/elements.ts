import { z } from "zod";
import type { ScriptFormat } from "../config.ts";
import { gateResult } from "../gates/gate-result.ts";
import { readReply } from "../llm/reply.ts";
import type { ModelRunner } from "../model/types.ts";
import type { JudgeCell } from "./context.ts";
import { lessonElementRequest, topicElementRequest } from "./element-prompts.ts";
import { parseStrictJson } from "./strict-json.ts";

interface ElementsInput {
  script: string;
  term: string;
  declaredCases: string[];
  cell: JudgeCell;
  model: string;
}

const criterion = z.strictObject({ reason: z.string().trim().min(1), pass: z.boolean() });

function summarize(raw: unknown, keys: string[], format: ScriptFormat) {
  const schema = z.record(z.enum(keys), criterion);
  const decisions = schema.parse(raw);
  const failures: string[] = [];
  const rejected: string[] = [];
  const accepted: string[] = [];
  const ordered: string[] = [];
  for (const [key, decision] of Object.entries(decisions)) {
    const finding = `${key}: ${decision.pass ? "pass" : "FAIL"} — ${decision.reason}`;
    ordered.push(finding);
    if (decision.pass) accepted.push(finding);
    else {
      failures.push(key);
      rejected.push(finding);
    }
  }
  const satisfied = !failures.length;
  const detail = satisfied
    ? "All instructional criteria verified."
    : `Revise these criteria: ${failures.join(", ")}`;
  return gateResult(
    "elements",
    satisfied,
    detail,
    format === "course" ? rejected.concat(accepted) : ordered,
  );
}

export function elementsUnavailableGate(error: unknown) {
  const reason = error instanceof Error ? error.message : String(error);
  return gateResult("elements", false, `Unable to verify instruction: ${reason.substring(0, 120)}`);
}

export function runElementsJudge(
  llm: ModelRunner,
  input: ElementsInput,
  format: ScriptFormat = "course",
) {
  const { cell, script, model } = input;
  const { user, system, criteria } =
    cell.kind === "topic"
      ? topicElementRequest(cell, input, format)
      : lessonElementRequest(cell, script, format);
  const label = `check teaching moves (${cell.kind})`;
  return readReply(
    llm,
    { user, system, model, label, cacheSystem: true, agent: "scriptJudge", maxTokens: 700 },
    (text) => summarize(parseStrictJson(text, label), criteria, format),
  );
}
