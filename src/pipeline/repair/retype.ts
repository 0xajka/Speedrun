import { z } from "zod";
import { TOPIC_TYPES } from "../../../contracts/course/kinds.ts";
import { parseStrictJson } from "../judges/strict-json.ts";
import { readPrompt } from "../llm/prompt-file.ts";
import { completedText } from "../llm/reply.ts";
import type { ModelRunner } from "../model/types.ts";
import { joinPrompt, promptText, wrapUntrusted } from "../prompts/untrusted.ts";

const RETYPE_MAX_TOKENS = 400;
const reply = z.strictObject({ type: z.enum(TOPIC_TYPES), reason: z.string() });

export interface RetypeInput {
  readonly model: string;
  readonly label: string;
  readonly term: string;
  readonly definition: string;
  readonly statements: readonly string[];
  readonly current: string;
  readonly evidence: readonly string[];
}

export async function chooseTopicType(
  llm: ModelRunner,
  input: RetypeInput,
): Promise<(typeof TOPIC_TYPES)[number] | null> {
  const user = joinPrompt([
    promptText`TOPIC:\n${wrapUntrusted("atoms", `${input.term}: ${input.definition}`)}`,
    promptText`CURRENT TYPE:\n${wrapUntrusted("atoms", input.current)}`,
    promptText`SUPPLIED FACTS:\n${wrapUntrusted("atoms", input.statements.map((line) => `- ${line}`).join("\n"))}`,
    promptText`WHAT THE BEAT CHECK SAID:\n${wrapUntrusted("lesson-text", input.evidence.join("\n"))}`,
  ]);
  const request = {
    agent: "scriptWriter" as const,
    model: input.model,
    system: readPrompt("repair/retype.md"),
    user,
    maxTokens: RETYPE_MAX_TOKENS,
    label: `${input.label} retype`,
  };
  const result = await llm(request);
  const chosen = reply.parse(parseStrictJson(completedText(result, request), request.label));
  return chosen.type === input.current ? null : chosen.type;
}
