import { AGENTS } from "../agents.ts";
import { costEventFor } from "../cost/cost-event.ts";
import type { ModelRunner } from "../model/types.ts";
import { carriesWrappedText } from "../prompts/untrusted.ts";
import type { RecordCost, ToolLayer } from "./layer.ts";

export class UntrustedInSystemError extends Error {
  readonly retryable = false;

  constructor(label: string) {
    super(
      `modelTool: ${label} puts wrapped outside text in the system prompt; it belongs in the user turn`,
    );
    this.name = "UntrustedInSystemError";
  }
}

export function modelTool(
  layer: ToolLayer,
  runner: ModelRunner,
  record: RecordCost,
  singleAttempt = false,
): ModelRunner {
  return async (request) => {
    if (carriesWrappedText(request.system)) throw new UntrustedInSystemError(request.label);
    return layer.call(
      {
        service: "chat",
        singleAttempt,
        model: request.model,
        signal: request.signal,
        agent: request.agent,
        stage: AGENTS[request.agent].stage,
        unit: "token",
      },
      async () => {
        const response = await runner(request);
        return {
          value: response,
          bill: (requestId, at) => costEventFor(request, response, layer.driver, at, requestId),
        };
      },
      record,
    );
  };
}
