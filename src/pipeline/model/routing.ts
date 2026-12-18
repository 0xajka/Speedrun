import { AGENTS, type AgentId, type AgentInput } from "../agents.ts";
import { PRICE_TABLE, VENDOR_MODEL_IDS } from "../llm/pricing-table.ts";
import {
  CHECKS,
  MODEL_CHOICE,
  type ModelChoiceTable,
  type ModelVendor,
  SERVICE_MODELS,
  vendorOfMaker,
} from "../models.ts";
import { otherScriptCompany } from "./script-pairing.ts";
import type { ModelRequest } from "./types.ts";

export type GatewayProviderId = "anthropic" | "bedrock" | "openai" | "mistral";

export interface GatewayProviderOptions {
  readonly only: readonly GatewayProviderId[];
  readonly zeroDataRetention?: true;
}

export interface GatewayRouting {
  readonly vendor: ModelVendor;
  readonly model: string;
  readonly batch: boolean;
  readonly carriesLearnerText: boolean;
  readonly isChecker: boolean;
  readonly providerOptions: {
    readonly gateway: GatewayProviderOptions;
  };
}

export interface GatewayRoutingOptions {
  readonly choice?: ModelChoiceTable | undefined;
  readonly standbyCheckerEnabled?: boolean | undefined;
}

export class GatewayRoutingError extends Error {
  readonly retryable = false;

  constructor(detail: string) {
    super(`GatewayRoutingError: ${detail}`);
    this.name = "GatewayRoutingError";
  }
}

export const GATEWAY_ONLY_BY_VENDOR: Readonly<Record<ModelVendor, readonly GatewayProviderId[]>> = {
  anthropic: ["anthropic", "bedrock"],
  openai: ["openai"],
  mistral: ["mistral"],
};

const LEARNER_TEXT_INPUTS: ReadonlySet<AgentInput> = new Set([
  "goal-text",
  "owner-chat",
  "owner-request",
  "learner-answer",
  "correction-claim",
]);

const JOB_ROUTES = new Map(
  (Object.keys(AGENTS) as AgentId[]).map((agent) => {
    const checkedWork = CHECKS.filter((pair) => pair.checkedBy === agent);
    const learnerInput = AGENTS[agent].reads.find((input) => LEARNER_TEXT_INPUTS.has(input));
    return [
      agent,
      {
        checkedWork,
        checkedBy: CHECKS.filter((pair) => pair.made === agent),
        learnerInput,
        allowsCorrectionClaim: agent === "correctionChecker" && learnerInput === "correction-claim",
        standbyModel:
          checkedWork.length > 0 && MODEL_CHOICE[agent].vendor === "openai" && !learnerInput
            ? SERVICE_MODELS.standbyChecker.model
            : null,
        fixedModel: agent === "imageChecker" ? MODEL_CHOICE.imageChecker.model : null,
      },
    ] as const;
  }),
);

const ALLOWED_VENDORS: ReadonlySet<string> = new Set(["anthropic", "openai", "mistral"]);

const KNOWN_SUFFIX_VENDORS: ReadonlyMap<string, string> = new Map([
  ...PRICE_TABLE.map((row) => {
    const slash = row.model.indexOf("/");
    const suffix = slash >= 0 ? row.model.slice(slash + 1) : row.model;
    return [suffix, row.vendor] as const;
  }),
  ...Object.entries(VENDOR_MODEL_IDS).map(([vendorId, gatewayId]) => {
    const slash = gatewayId.indexOf("/");
    const vendor = slash >= 0 ? gatewayId.slice(0, slash) : "";
    return [vendorId, vendor] as const;
  }),
]);

export function gatewayVendorOf(model: string): ModelVendor | null {
  const slash = model.indexOf("/");
  if (slash <= 0 || slash === model.length - 1) return null;
  const prefix = model.slice(0, slash);
  if (!ALLOWED_VENDORS.has(prefix)) return null;
  const suffix = model.slice(slash + 1);
  const knownVendor = KNOWN_SUFFIX_VENDORS.get(suffix);
  if (knownVendor !== undefined && knownVendor !== prefix) return null;
  return prefix as ModelVendor;
}

function checkLearnerText(
  request: ModelRequest,
  vendor: ModelVendor,
  policy: { learnerInput: AgentInput | undefined; allowsCorrectionClaim: boolean },
): boolean {
  const learnerText =
    request.carriesLearnerText === true ||
    request.learnerTextInput !== undefined ||
    policy.learnerInput !== undefined;
  const correctionClaim =
    policy.allowsCorrectionClaim &&
    (request.learnerTextInput === "correction-claim" ||
      (request.learnerTextInput === undefined && request.carriesLearnerText !== true));
  if (learnerText && vendor !== "anthropic" && !(vendor === "openai" && correctionClaim)) {
    throw new GatewayRoutingError(
      `refused ${request.agent} on ${vendor}: call carrying learner-typed text must route to anthropic`,
    );
  }
  return learnerText;
}

function checkCompanies(
  request: ModelRequest,
  vendor: ModelVendor,
  choice: ModelChoiceTable,
  policy: { checkedWork: typeof CHECKS; checkedBy: typeof CHECKS },
  repair: ReturnType<typeof otherScriptCompany>,
) {
  const invalid = repair
    ? choice.scriptWriter.vendor !== "anthropic" ||
      choice.scriptAccuracyJudge.vendor !== "openai" ||
      vendor === repair.counterpart.vendor ||
      vendor === request.writerVendor
    : policy.checkedWork.some(
        (pair) => vendorOfMaker(pair.made, choice) === vendor || request.writerVendor === vendor,
      ) || policy.checkedBy.some((pair) => choice[pair.checkedBy].vendor === vendor);
  if (invalid) throw new GatewayRoutingError("writer and checker must be different companies");
}

export function routeGatewayRequest(
  request: ModelRequest,
  options: GatewayRoutingOptions = {},
): GatewayRouting {
  const choice = options.choice ?? MODEL_CHOICE;
  const repair = otherScriptCompany(request, choice);
  const row = repair?.selected ?? choice[request.agent];
  const policy = JOB_ROUTES.get(request.agent);
  if (!policy || !Object.hasOwn(choice, request.agent) || request.model !== row?.model) {
    throw new GatewayRoutingError("model does not match the configured choice for this job");
  }
  const vendor = gatewayVendorOf(row.model);
  if (vendor === null || vendor !== row.vendor) {
    throw new GatewayRoutingError(
      `refused ${request.agent} model "${request.model}": gateway calls require an allowed vendor/model id (anthropic, openai or mistral)`,
    );
  }
  const checker = policy.checkedWork.length > 0;
  const learnerText = checkLearnerText(request, vendor, policy);
  if (policy.fixedModel && row.model !== policy.fixedModel) {
    throw new GatewayRoutingError("image checks require the configured Claude Opus image checker");
  }
  if (
    vendor === "mistral" &&
    (row.model !== policy.standbyModel || options.standbyCheckerEnabled !== true)
  ) {
    throw new GatewayRoutingError("standby is not enabled for this checking job");
  }
  checkCompanies(request, vendor, choice, policy, repair);
  const zeroDataRetention =
    checker || repair !== undefined || (request.batch === true && learnerText);
  const gateway: GatewayProviderOptions = {
    only: [...GATEWAY_ONLY_BY_VENDOR[vendor]],
    ...(zeroDataRetention ? { zeroDataRetention: true } : {}),
  };
  return {
    vendor,
    model: row.model,
    batch: false,
    carriesLearnerText: learnerText,
    isChecker: checker,
    providerOptions: { gateway },
  };
}

function sameProviders(actual: readonly string[], expected: readonly string[]): boolean {
  return actual.length === expected.length && expected.every((name, i) => actual[i] === name);
}

export function assertGatewayPayloadRouting(
  payload: {
    readonly model: string;
    readonly providerOptions?: {
      readonly gateway?: {
        readonly only?: readonly string[];
        readonly zeroDataRetention?: boolean;
      };
    };
  },
  route: GatewayRouting,
): void {
  if (
    route.batch ||
    payload.model !== route.model ||
    gatewayVendorOf(payload.model) !== route.vendor
  ) {
    throw new GatewayRoutingError(
      "outgoing chat model or dispatch differs from its approved live route",
    );
  }
  const gateway = payload.providerOptions?.gateway;
  if (
    !gateway ||
    !Array.isArray(gateway.only) ||
    !sameProviders(gateway.only, GATEWAY_ONLY_BY_VENDOR[route.vendor])
  ) {
    throw new GatewayRoutingError("outgoing chat is missing its approved provider pins");
  }
  if (
    gateway.zeroDataRetention !== route.providerOptions.gateway.zeroDataRetention ||
    (route.isChecker && gateway.zeroDataRetention !== true)
  ) {
    throw new GatewayRoutingError("outgoing chat is missing its approved retention policy");
  }
}
