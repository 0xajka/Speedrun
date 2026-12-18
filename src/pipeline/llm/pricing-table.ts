export const pricedModel = {
  fable: "anthropic/claude-fable-5.2",
  opus: "anthropic/claude-opus-5.5",
  sonnet: "anthropic/claude-sonnet-5.5",
  haiku: "anthropic/claude-haiku-5.5",
  astra: "openai/gpt-6.2-astra",
  embedding: "openai/text-embedding-3-small",
  whisper: "openai/whisper-1",
  image: "openai/gpt-image-2",
  mistral: "mistral/mistral-large-3",
  exa: "exa/search",
  cartesia: "sonic-3.6",
} as const;

export type PriceRoute = "gateway" | "direct";

export type PriceVendor = "anthropic" | "openai" | "mistral" | "exa" | "cartesia";

export type PriceUnit =
  | "inputToken"
  | "outputToken"
  | "cacheRead"
  | "cacheWrite5m"
  | "cacheWrite1h"
  | "request"
  | "page"
  | "character"
  | "minute"
  | "image";

export type PriceEvidence = "measured" | "inferred" | "guess";

export interface PriceRow {
  id: string;
  route: PriceRoute;
  vendor: PriceVendor;
  model: string;
  unit: PriceUnit;
  usdPerUnit: number;
  batchMultiplier: number | null;
  longPromptAbove: number | null;
  longPromptMultiplier: number | null;
  evidence: PriceEvidence;
  sourceUrl: string;
  checkedOn: string;
}

const MILLION = 1_000_000;
const CHECKED_ON = "2026-12-03";
const GATEWAY_BATCH = 0.5;

const ANTHROPIC_PRICING = "https://platform.claude.com/docs/en/about-claude/pricing";
const OPENAI_PRICING = "https://developers.openai.com/api/docs/pricing";
const OPENAI_LEGACY_PRICING = "https://platform.openai.com/docs/pricing";
const OPENAI_IMAGE_PRICING = "https://developers.openai.com/api/docs/guides/image-generation";
const MISTRAL_PRICING = "https://mistral.ai/pricing";
const GATEWAY_WEB_SEARCH = "https://vercel.com/docs/ai-gateway/models-and-providers/web-search";
const CARTESIA_PRICING = "https://cartesia.ai/pricing";

interface ModelPrices {
  route: PriceRoute;
  vendor: PriceVendor;
  model: string;
  sourceUrl: string;
  longPromptAbove?: number;
  longPromptMultiplier?: number;
  units: ReadonlyArray<{
    unit: PriceUnit;
    usdPerUnit: number;
  }>;
}

function rowsFor(prices: ModelPrices): PriceRow[] {
  return prices.units.map(({ unit, usdPerUnit }) => ({
    id: `${prices.model}:${unit}`,
    route: prices.route,
    vendor: prices.vendor,
    model: prices.model,
    unit,
    usdPerUnit,
    batchMultiplier:
      prices.route === "gateway" && (prices.vendor === "anthropic" || prices.vendor === "openai")
        ? GATEWAY_BATCH
        : null,
    longPromptAbove: prices.longPromptAbove ?? null,
    longPromptMultiplier: prices.longPromptMultiplier ?? null,
    evidence: "measured",
    sourceUrl: prices.sourceUrl,
    checkedOn: CHECKED_ON,
  }));
}

function anthropicTokens(
  model: string,
  perMillion: { input: number; output: number; cacheRead?: number },
  longPromptAbove?: number,
): ModelPrices {
  return {
    route: "gateway",
    vendor: "anthropic",
    model,
    sourceUrl: ANTHROPIC_PRICING,
    ...(longPromptAbove === undefined ? {} : { longPromptAbove }),
    units: [
      {
        unit: "inputToken",
        usdPerUnit: perMillion.input / MILLION,
      },
      {
        unit: "outputToken",
        usdPerUnit: perMillion.output / MILLION,
      },
      ...(perMillion.cacheRead === undefined
        ? []
        : [
            {
              unit: "cacheRead" as const,
              usdPerUnit: perMillion.cacheRead / MILLION,
            },
          ]),
    ],
  };
}

const MODEL_PRICES: readonly ModelPrices[] = [
  anthropicTokens(pricedModel.fable, { input: 8, output: 40, cacheRead: 0.2 }),
  anthropicTokens(pricedModel.opus, { input: 4, output: 20, cacheRead: 0.2 }),
  anthropicTokens(pricedModel.sonnet, { input: 2, output: 10, cacheRead: 0.1 }),
  anthropicTokens(pricedModel.haiku, { input: 0.1, output: 0.5 }, 100_000),
  {
    route: "gateway",
    vendor: "openai",
    model: pricedModel.astra,
    sourceUrl: OPENAI_PRICING,
    longPromptAbove: 272_000,
    longPromptMultiplier: 2,
    units: [
      { unit: "inputToken", usdPerUnit: 8 / MILLION },
      { unit: "outputToken", usdPerUnit: 40 / MILLION },
      { unit: "cacheRead", usdPerUnit: 0.4 / MILLION },
    ],
  },
  {
    route: "gateway",
    vendor: "openai",
    model: pricedModel.embedding,
    sourceUrl: OPENAI_PRICING,
    units: [{ unit: "inputToken", usdPerUnit: 0.02 / MILLION }],
  },
  {
    route: "gateway",
    vendor: "openai",
    model: pricedModel.whisper,
    sourceUrl: OPENAI_LEGACY_PRICING,
    units: [{ unit: "minute", usdPerUnit: 0.006 }],
  },
  {
    route: "gateway",
    vendor: "openai",
    model: pricedModel.image,
    sourceUrl: OPENAI_IMAGE_PRICING,
    units: [
      { unit: "inputToken", usdPerUnit: 5 / MILLION },
      { unit: "outputToken", usdPerUnit: 30 / MILLION },
      { unit: "image", usdPerUnit: 0.041 },
    ],
  },
  {
    route: "gateway",
    vendor: "mistral",
    model: pricedModel.mistral,
    sourceUrl: MISTRAL_PRICING,
    units: [
      { unit: "inputToken", usdPerUnit: 0.5 / MILLION },
      { unit: "outputToken", usdPerUnit: 1.5 / MILLION },
    ],
  },
  {
    route: "gateway",
    vendor: "exa",
    model: pricedModel.exa,
    sourceUrl: GATEWAY_WEB_SEARCH,
    units: [{ unit: "request", usdPerUnit: 7 / 1000 }],
  },
  {
    route: "direct",
    vendor: "cartesia",
    model: pricedModel.cartesia,
    sourceUrl: CARTESIA_PRICING,
    units: [{ unit: "character", usdPerUnit: 49 / 1_250_000 }],
  },
];

export const PRICE_TABLE: readonly PriceRow[] = MODEL_PRICES.flatMap(rowsFor);

export const VENDOR_MODEL_IDS: Readonly<Record<string, string>> = {
  "claude-fable-5-2": pricedModel.fable,
  "claude-opus-5-5": pricedModel.opus,
  "claude-sonnet-5-5": pricedModel.sonnet,
  "claude-haiku-5-5": pricedModel.haiku,
  "gpt-6.2-astra": pricedModel.astra,
  "text-embedding-3-small": pricedModel.embedding,
  "whisper-1": pricedModel.whisper,
  "gpt-image-2": pricedModel.image,
  "mistral-large-3": pricedModel.mistral,
};

export const PRICE_MAX_AGE_DAYS = 45;

const DAY_MS = 24 * 60 * 60 * 1000;

export function staleRows(
  rows: readonly PriceRow[],
  today: Date,
  maxAgeDays: number = PRICE_MAX_AGE_DAYS,
): PriceRow[] {
  return rows.filter((row) => {
    const checked = Date.parse(`${row.checkedOn}T00:00:00Z`);
    if (Number.isNaN(checked)) {
      throw new Error(`staleRows: row ${row.id} has checkedOn ${row.checkedOn}, not a date`);
    }
    return today.getTime() - checked > maxAgeDays * DAY_MS;
  });
}
