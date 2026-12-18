import { z } from "zod";
import type { ScriptFormat } from "../config.ts";
import { gateResult } from "../gates/gate-result.ts";
import type { GateResult } from "../gates/types.ts";
import { readPrompt } from "../llm/prompt-file.ts";
import { readReply } from "../llm/reply.ts";
import type { ModelRunner } from "../model/types.ts";
import { promptText, wrapUntrusted } from "../prompts/untrusted.ts";
import { parseStrictJson } from "./strict-json.ts";

export interface FutureScan {
  gate: GateResult;
  hits: string[];
  scope: string;
}

const item = z.strictObject({ acceptable: z.boolean(), term: z.string(), reason: z.string() });
const response = z.strictObject({ verdicts: item.array() });
const label = "classify unfamiliar words";
const key = (term: string) => term.toLowerCase().trim();

export function futureTermUser(script: string, hits: string[]) {
  const entries = hits.map((term) => `- ${term}`).join("\n");
  return promptText`SCRIPT:
${wrapUntrusted("lesson-text", script)}

Vocabulary to classify
${wrapUntrusted("lesson-text", entries)}`;
}

export function parseFutureRuling(raw: string, hits: string[]) {
  const parsed = response.parse(parseStrictJson(raw, label));
  const terms = new Set(hits.map(key));
  const returned = parsed.verdicts.map((row) => key(row.term));
  if (
    returned.length !== terms.size ||
    new Set(returned).size !== terms.size ||
    returned.some((name) => !terms.has(name))
  )
    throw new Error("Review must decide once on every hit");
  return { ...parsed, allAcceptable: !parsed.verdicts.some((row) => !row.acceptable) };
}

export function futureJudgeFailedGate(scan: FutureScan, error: unknown) {
  const cause = error instanceof Error ? error.message : String(error);
  return {
    ...scan.gate,
    detail: `${scan.gate.detail}. The classify unfamiliar words failed: ${cause.slice(0, 120)}`,
  };
}

export async function judgeFutureScan(
  llm: ModelRunner,
  scan: FutureScan,
  script: string,
  model: string,
  _format: ScriptFormat = "course",
): Promise<GateResult> {
  if (!scan.hits.length || scan.gate.pass) return scan.gate;
  const ruling = await readReply(
    llm,
    {
      agent: "scriptJudge",
      label,
      cacheSystem: true,
      model,
      maxTokens: 800,
      user: futureTermUser(script, scan.hits),
      system: readPrompt("review/vocabulary.md"),
    },
    (raw) => parseFutureRuling(raw, scan.hits),
  );
  const findings = ruling.verdicts.filter((row) => ruling.allAcceptable || !row.acceptable);
  const detail = ruling.allAcceptable
    ? `Ordinary usage confirmed for ${scan.hits.length} terms (${scan.scope}).`
    : `${scan.gate.detail}. Requires instruction: ${findings.map((row) => row.term).join(", ")}`;
  return gateResult(
    scan.gate.gate,
    ruling.allAcceptable,
    detail,
    findings.map((row) => `${row.term}: ${row.reason}`),
  );
}
