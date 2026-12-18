import { GatewayRefusalError, ModelRefusal } from "../llm/reply.ts";
import type { ModelChoiceTable, ModelFor } from "../models.ts";
import type { ModelRequest, ModelRunner } from "./types.ts";

const otherCompany = Symbol("script repair with the other company");

type ScriptRequest = ModelRequest & { [otherCompany]?: true };

export function scriptRepairRunner(run: ModelRunner, modelFor: ModelFor): ModelRunner {
  const opposite = new Map([
    ["scriptWriter", modelFor("scriptAccuracyJudge")],
    ["scriptAccuracyJudge", modelFor("scriptWriter")],
  ]);
  return (request) => {
    const approved: ScriptRequest =
      opposite.get(request.agent) === request.model
        ? { ...request, [otherCompany]: true }
        : request;
    return run(approved).catch((error: unknown) => {
      if (error instanceof GatewayRefusalError)
        throw new ModelRefusal(request.agent, request.model, error.message);
      throw error;
    });
  };
}

export function otherScriptCompany(request: ScriptRequest, choice: ModelChoiceTable) {
  if (!request[otherCompany]) return undefined;
  if (request.agent === "scriptWriter")
    return { selected: choice.scriptAccuracyJudge, counterpart: choice.scriptWriter };
  if (request.agent === "scriptAccuracyJudge")
    return { selected: choice.scriptWriter, counterpart: choice.scriptAccuracyJudge };
  return undefined;
}
