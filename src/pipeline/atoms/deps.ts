import { type CHECKERS, WRITERS } from "../../../contracts/course/kinds.ts";
import { type CostEvent, isStandIn } from "../cost/cost-event.ts";
import type { UnknownPrice } from "../cost/meter.ts";
import { vendorOf } from "../llm/pricing.ts";
import { standInEmbedder } from "../model/stand-ins/embeddings.ts";
import { type ImageMaker, standInImageMaker } from "../model/stand-ins/images.ts";
import type { TopicEmbedder } from "../model/topic-embeddings.ts";
import type { ModelDriverName, ModelRunner } from "../model/types.ts";
import { MODEL_CHOICE, type ModelChoiceTable, type ModelFor, modelChoiceFrom } from "../models.ts";
import { createToolLayer, type ToolLayer, type ToolLayerOptions } from "../tools/layer.ts";
import { modelTool } from "../tools/model.ts";
import { embeddingTool, type MeteredEmbedder, type VendorServices } from "../tools/services.ts";

export type Writer = (typeof WRITERS)[number];
export type Checker = (typeof CHECKERS)[number];
export interface AtomDeps {
  readonly driver: ModelDriverName;
  readonly runner: ModelRunner;
  readonly layer: ToolLayer;
  readonly choice: ModelChoiceTable;
  readonly embedder: MeteredEmbedder;
  readonly makeImage: ImageMaker;
  readonly signal?: AbortSignal;
}

export interface Metered {
  readonly driver: ModelDriverName;
  readonly llm: ModelRunner;
  readonly embed: TopicEmbedder;
  readonly modelFor: ModelFor;
  readonly choice: ModelChoiceTable;
  readonly costs: CostEvent[];
  readonly signal?: AbortSignal;
}

export interface DriverChoice {
  readonly driver: ModelDriverName;
  readonly runner: ModelRunner;
  readonly unknownPrice: UnknownPrice;
  readonly services?: VendorServices | undefined;
}

const wordCount = (texts: readonly string[]) =>
  texts.reduce((sum, text) => sum + (text.match(/\S+/g)?.length ?? 0), 0);

const standInMeteredEmbedder: MeteredEmbedder = async (texts) => ({
  vectors: await standInEmbedder(texts),
  inputTokens: wordCount(texts),
});

const STAND_IN_SERVICES: VendorServices = {
  embed: standInMeteredEmbedder,
  makeImage: standInImageMaker,
};

function servicesFor(chosen: DriverChoice): VendorServices {
  if (isStandIn(chosen.driver)) return STAND_IN_SERVICES;
  if (chosen.services !== undefined) return chosen.services;
  throw new Error(
    `atomDeps: MODEL_DRIVER=${chosen.driver} came without its embedding and image services`,
  );
}

export function atomDeps(
  chosen: DriverChoice,
  tools: Omit<ToolLayerOptions, "driver" | "unknownPrice"> = {},
  choice: ModelChoiceTable = MODEL_CHOICE,
): AtomDeps {
  const services = servicesFor(chosen);
  return {
    driver: chosen.driver,
    runner: chosen.runner,
    layer: createToolLayer({ ...tools, driver: chosen.driver, unknownPrice: chosen.unknownPrice }),
    choice,
    embedder: services.embed,
    makeImage: services.makeImage,
  };
}

const toFloat32 = (vectors: number[][]) => vectors.map((vector) => vector.map(Math.fround));

export function meter(deps: AtomDeps): Metered {
  const costs: CostEvent[] = [];
  const record = (event: CostEvent) => {
    costs.push(event);
  };
  const embed = embeddingTool(deps.layer, deps.embedder, record, { agent: null, stage: "3" });
  return {
    driver: deps.driver,
    llm: modelTool(deps.layer, deps.runner, record),
    embed: async (texts) => (texts.length === 0 ? [] : toFloat32(await embed(texts))),
    modelFor: modelChoiceFrom(deps.choice),
    choice: deps.choice,
    costs,
    ...(deps.signal === undefined ? {} : { signal: deps.signal }),
  };
}

function companyOf(model: string): Writer | null {
  const vendor = vendorOf(model);
  return WRITERS.find((writer) => writer === vendor) ?? null;
}

export function writerCompany(answeredBy: string): Writer {
  const company = companyOf(answeredBy);
  if (company === null) throw new Error(`writerCompany: ${answeredBy} is not a known writer`);
  return company;
}

export function checkerCompany(
  meter: Pick<Metered, "driver" | "choice">,
  agent: keyof ModelChoiceTable,
  answeredBy: string,
): Checker {
  const asked = meter.choice[agent].vendor;
  const answered = companyOf(answeredBy);
  if (answered !== null && isStandIn(meter.driver)) return "stand-in";
  if (answered === asked) return asked;
  throw new Error(
    `checkerCompany: ${agent} was asked of ${asked} but ${answeredBy} answered under MODEL_DRIVER=${meter.driver}`,
  );
}
