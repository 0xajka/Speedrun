import type { AgentId } from "../agents.ts";
import type { ModelRunner } from "../model/types.ts";
import { completedText } from "./reply.ts";

export type Effort = "low" | "medium" | "high";

interface WriteRequest {
  agent: AgentId;
  system: string;
  user: string;
  model: string;
  label: string;
  effort?: Effort;
  maxTokens?: number;
}

const WRITER_MIN_MAX_TOKENS = 16000;

const LOWER_EFFORT: Record<Effort, Effort> = { high: "medium", medium: "low", low: "low" };

export async function writeDraft(llm: ModelRunner, request: WriteRequest): Promise<string> {
  const maxTokens = Math.max(request.maxTokens ?? 0, WRITER_MIN_MAX_TOKENS);
  const call = (effort: Effort) =>
    llm({
      agent: request.agent,
      model: request.model,
      system: request.system,
      user: request.user,
      maxTokens,
      thinking: { effort },
      cacheSystem: true,
      label: request.label,
    });
  const effort = request.effort ?? "high";
  let result = await call(effort);
  if (!result.text.trim() && result.stopReason === "max_tokens" && effort !== "low") {
    result = await call(LOWER_EFFORT[effort]);
  }
  return completedText(result, { ...request, maxTokens });
}
