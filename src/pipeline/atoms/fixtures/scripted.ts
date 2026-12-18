import type { ModelRequest, ModelResponse, ModelRunner } from "../../model/types.ts";
import { SERVICE_MODELS, vendorModelId } from "../../models.ts";
import { type AtomDeps, atomDeps, type Metered, meter } from "../deps.ts";

interface ScriptedAnswer {
  readonly record?: unknown;
  readonly text?: string;
  readonly stopReason?: string;
  readonly model?: string;
}

export type Script = (request: ModelRequest, asked: number) => ScriptedAnswer;

export interface Scripted {
  readonly runner: ModelRunner;
  readonly asked: ModelRequest[];
}

const standInModel = (request: ModelRequest) =>
  vendorModelId(
    request.model.startsWith("anthropic/") ? request.model : SERVICE_MODELS.standInChecker.model,
  );

function scripted(script: Script): Scripted {
  const asked: ModelRequest[] = [];
  const runner: ModelRunner = async (request) => {
    asked.push(request);
    const answer = script(request, asked.filter((item) => item.label === request.label).length);
    const response: ModelResponse = {
      text: answer.text ?? JSON.stringify(answer.record ?? {}),
      stopReason: answer.stopReason ?? "end_turn",
      model: answer.model ?? standInModel(request),
      usage: { inputTokens: 10, outputTokens: 10, cacheReadTokens: 0, cacheWriteTokens: 0 },
    };
    return response;
  };
  return { runner, asked };
}

export function scriptedDeps(script: Script) {
  const made = scripted(script);
  const deps: AtomDeps = atomDeps({
    driver: "recorded",
    runner: made.runner,
    unknownPrice: "record",
  });
  const metered: Metered = meter(deps);
  return { ...made, deps, metered };
}
