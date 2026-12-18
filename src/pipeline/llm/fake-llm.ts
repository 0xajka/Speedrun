import type { ModelRequest, ModelResponse, ModelRunner } from "../model/types.ts";

type FakeReply = string | Partial<ModelResponse> | ((request: ModelRequest) => string);

export interface FakeLlm {
  llm: ModelRunner;
  requests: ModelRequest[];
}

const ZERO_USAGE = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

export function fakeLlm(route: (request: ModelRequest) => FakeReply): FakeLlm {
  const requests: ModelRequest[] = [];
  const llm: ModelRunner = async (request) => {
    requests.push(request);
    const reply = route(request);
    const resolved = typeof reply === "function" ? reply(request) : reply;
    const partial = typeof resolved === "string" ? { text: resolved } : resolved;
    return {
      text: "",
      stopReason: "end_turn",
      usage: ZERO_USAGE,
      model: request.model,
      ...partial,
    };
  };
  return { llm, requests };
}

export function queuedLlm(replies: FakeReply[]): FakeLlm {
  return fakeLlm(() => {
    const next = replies.shift();
    if (next === undefined) throw new Error("queuedLlm: no reply queued");
    return next;
  });
}
