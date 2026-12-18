import type { ModelRequest, ModelResponse, ModelRunner } from "../model/types.ts";

export class ModelRefusal extends Error {
  readonly agent: ModelRequest["agent"];
  constructor(agent: ModelRequest["agent"], model: string, detail = `${agent}: ${model} declined`) {
    super(detail);
    this.agent = agent;
  }
}

export class InvalidModelReply extends Error {}

export function completedText(reply: ModelResponse, request: ModelRequest): string {
  if (["refusal", "content_filter", "safety", "blocked"].includes(reply.stopReason))
    throw new ModelRefusal(request.agent, request.model);
  if (!["end_turn", "tool_use", "stop", "stop_sequence"].includes(reply.stopReason))
    throw new InvalidModelReply(`${request.label}: incomplete or truncated at ${reply.stopReason}`);
  const text = reply.text.trim();
  if (!text) throw new InvalidModelReply(`${request.label}: empty response`);
  return text;
}

export async function readReply<T>(
  llm: ModelRunner,
  request: ModelRequest,
  parse: (text: string) => T,
  attempts = 2,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    const reply = await llm(request);
    try {
      return parse(completedText(reply, request));
    } catch (error) {
      if (error instanceof ModelRefusal) throw error;
      if (attempt >= attempts)
        throw new InvalidModelReply(
          `${request.label} failed after ${attempt} attempts: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
  }
}

export class GatewayRefusalError extends Error {
  readonly retryable = false;

  constructor() {
    super("GatewayRefusalError: the model declined the request");
    this.name = "GatewayRefusalError";
  }
}
