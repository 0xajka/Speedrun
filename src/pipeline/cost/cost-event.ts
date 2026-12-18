import { randomUUID } from "node:crypto";
import { AGENTS, type AgentId, type AgentStage } from "../agents.ts";
import { type PriceOptions, priceUnitsUsd, priceUsd, vendorOf } from "../llm/pricing.ts";
import type { PriceUnit, PriceVendor } from "../llm/pricing-table.ts";
import type { ModelDriverName, ModelRequest, ModelResponse } from "../model/types.ts";
import { dearestTokensUsd, dearestUnitsUsd } from "./dearest.ts";

export type ToolService = "chat" | "search" | "voice" | "speech" | "images" | "embeddings";

type CostUnit = "token" | PriceUnit;

export interface CostEvent {
  logicalCall?: string;
  requestId: string;
  answeredModel: string | null;
  outcome: "answered" | "rejected" | "unresolved";
  agent: AgentId | null;
  stage: AgentStage;
  service: ToolService;
  driver: ModelDriverName;
  vendor: PriceVendor | null;
  model: string;
  unit: CostUnit;
  quantity: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  batch: boolean;
  usd: number | null;
  priced: boolean;
  at: Date;
}

const STAND_IN_DRIVERS: ReadonlySet<ModelDriverName> = new Set(["subscription-dev", "recorded"]);

export function isStandIn(driver: ModelDriverName): boolean {
  return STAND_IN_DRIVERS.has(driver);
}

export function costEventFor(
  request: ModelRequest,
  response: ModelResponse,
  driver: ModelDriverName,
  at: Date,
  requestId: string = randomUUID(),
  options: PriceOptions = {},
): CostEvent {
  const { usage } = response;
  const batch = options.batch ?? false;
  const vendor = vendorOf(response.model);
  const listed = isStandIn(driver) ? 0 : priceUsd(response.model, usage, { batch });
  return {
    requestId,
    answeredModel: response.model,
    outcome: "answered",
    agent: request.agent,
    stage: AGENTS[request.agent].stage,
    service: "chat",
    driver,
    vendor,
    model: request.model,
    unit: "token",
    quantity:
      usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + usage.cacheWriteTokens,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    cacheReadTokens: usage.cacheReadTokens,
    cacheWriteTokens: usage.cacheWriteTokens,
    batch,
    usd: listed ?? dearestTokensUsd(vendor, usage, batch),
    priced: listed !== null,
    at,
  };
}

export interface UnitUse {
  requestId: string;
  agent: AgentId | null;
  stage: AgentStage;
  service: Exclude<ToolService, "chat">;
  driver: ModelDriverName;
  model: string;
  unit: PriceUnit;
  quantity: number;
  at: Date;
}

export function unitCostEvent(use: UnitUse): CostEvent {
  const vendor = vendorOf(use.model);
  const listed = isStandIn(use.driver) ? 0 : priceUnitsUsd(use.model, use.unit, use.quantity);
  return {
    ...use,
    answeredModel: use.model,
    outcome: "answered",
    vendor,
    inputTokens: use.unit === "inputToken" ? use.quantity : 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    batch: false,
    priced: listed !== null,
    usd: listed ?? dearestUnitsUsd(vendor, use.unit, use.quantity),
  };
}

export function failedCostEvent(
  request: Pick<CostEvent, "model" | "service" | "agent" | "stage" | "unit">,
  driver: ModelDriverName,
  requestId: string,
  at: Date,
  rejected: boolean,
): CostEvent {
  const priced = rejected || isStandIn(driver);
  return {
    model: request.model,
    service: request.service,
    agent: request.agent,
    stage: request.stage,
    unit: request.unit,
    requestId,
    at,
    driver,
    answeredModel: null,
    outcome: rejected ? "rejected" : "unresolved",
    vendor: vendorOf(request.model),
    quantity: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    batch: false,
    usd: priced ? 0 : null,
    priced,
  };
}
