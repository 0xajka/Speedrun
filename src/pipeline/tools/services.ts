import type { AgentId, AgentStage } from "../agents.ts";
import type { CartesiaTake } from "../audio/cartesia.ts";
import type { HeardWord } from "../audio/spotcheck.ts";
import { type ToolService, unitCostEvent } from "../cost/cost-event.ts";
import type { PriceUnit } from "../llm/pricing-table.ts";
import type { ImageMaker } from "../model/stand-ins/images.ts";
import type { SearchHit, WebSearch } from "../model/stand-ins/search.ts";
import { SERVICE_MODELS } from "../models.ts";
import type { RecordCost, ToolLayer } from "./layer.ts";

export interface Caller {
  agent: AgentId | null;
  stage: AgentStage;
}

interface Measured<T> {
  value: T;
  quantity: number;
}

interface UnitService {
  service: Exclude<ToolService, "chat">;
  model: string;
  unit: PriceUnit;
}

function unitCall<T>(
  layer: ToolLayer,
  record: RecordCost,
  caller: Caller,
  service: UnitService,
  send: () => Promise<Measured<T>>,
): Promise<T> {
  return layer.call(
    { ...caller, ...service },
    async () => {
      const { value, quantity } = await send();
      return {
        value,
        bill: (requestId, at) =>
          unitCostEvent({ ...caller, ...service, requestId, driver: layer.driver, quantity, at }),
      };
    },
    record,
  );
}

export function searchTool(
  layer: ToolLayer,
  search: WebSearch,
  record: RecordCost,
  caller: Caller,
): WebSearch {
  const service = {
    service: "search",
    model: SERVICE_MODELS.search.model,
    unit: "request",
  } as const;
  return (query) =>
    unitCall<SearchHit[]>(layer, record, caller, service, async () => ({
      value: await search(query, record),
      quantity: 1,
    }));
}

export type Synthesize = (text: string) => Promise<CartesiaTake>;

export function voiceTool(
  layer: ToolLayer,
  synthesize: Synthesize,
  record: RecordCost,
  caller: Caller,
  voiceModel: string,
): Synthesize {
  const service = { service: "voice", model: voiceModel, unit: "character" } as const;
  return (text) =>
    unitCall(layer, record, caller, service, async () => ({
      value: await synthesize(text),
      quantity: text.length,
    }));
}

export interface Transcript {
  words: HeardWord[];
  durationSec: number;
}

export type Transcribe = (audioPath: string) => Promise<Transcript>;

const SECONDS_PER_MINUTE = 60;

export function speechTool(
  layer: ToolLayer,
  transcribe: Transcribe,
  record: RecordCost,
  caller: Caller,
): Transcribe {
  const model = SERVICE_MODELS.narrationCheck.model;
  const service = { service: "speech", model, unit: "minute" } as const;
  return (audioPath) =>
    unitCall(layer, record, caller, service, async () => {
      const transcript = await transcribe(audioPath);
      return { value: transcript, quantity: transcript.durationSec / SECONDS_PER_MINUTE };
    });
}

export const PRICED_IMAGE = { width: 1536, height: 1024 } as const;

export class UnpricedImageSizeError extends Error {
  readonly retryable = false;

  constructor(width: number, height: number) {
    super(
      `imageTool: the price table prices a ${PRICED_IMAGE.width}x${PRICED_IMAGE.height} image only, not ${width}x${height}`,
    );
    this.name = "UnpricedImageSizeError";
  }
}

export function imageTool(
  layer: ToolLayer,
  make: ImageMaker,
  record: RecordCost,
  caller: Caller,
): ImageMaker {
  const service = { service: "images", model: SERVICE_MODELS.images.model, unit: "image" } as const;
  return (request) => {
    if (request.width !== PRICED_IMAGE.width || request.height !== PRICED_IMAGE.height) {
      return Promise.reject(new UnpricedImageSizeError(request.width, request.height));
    }
    return unitCall(layer, record, caller, service, async () => ({
      value: await make(request),
      quantity: 1,
    }));
  };
}

interface Embedded {
  vectors: number[][];
  inputTokens: number;
}

export type MeteredEmbedder = (texts: readonly string[]) => Promise<Embedded>;

export interface VendorServices {
  readonly embed: MeteredEmbedder;
  readonly makeImage: ImageMaker;
}

export function embeddingTool(
  layer: ToolLayer,
  embed: MeteredEmbedder,
  record: RecordCost,
  caller: Caller,
): (texts: readonly string[]) => Promise<number[][]> {
  const model = SERVICE_MODELS.embeddings.model;
  const service = { service: "embeddings", model, unit: "inputToken" } as const;
  return (texts) =>
    unitCall(layer, record, caller, service, async () => {
      const { vectors, inputTokens } = await embed(texts);
      return { value: vectors, quantity: inputTokens };
    });
}
