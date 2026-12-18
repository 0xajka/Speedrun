import type { AgentId } from "../agents.ts";
import type { ModelRunner, ToolRequest, ToolSchema } from "../model/types.ts";

import { readReply } from "./reply.ts";

interface StructuredCall<T> {
  agent: AgentId;
  system: string;
  user: string;
  model: string;
  tool: ToolSchema;
  label: string;
  parse: (input: unknown) => T;
  maxTokens?: number;
  attempts?: number;
}

const STRUCTURED_DEFAULT_MAX_TOKENS = 2000;

export async function callStructured<T>(llm: ModelRunner, call: StructuredCall<T>): Promise<T> {
  const maxTokens = call.maxTokens ?? STRUCTURED_DEFAULT_MAX_TOKENS;
  const request: ToolRequest = {
    agent: call.agent,
    model: call.model,
    system: call.system,
    user: call.user,
    maxTokens,
    cacheSystem: true,
    label: call.label,
    tool: call.tool,
  };
  return readReply(llm, request, (text) => call.parse(JSON.parse(text)), call.attempts);
}
