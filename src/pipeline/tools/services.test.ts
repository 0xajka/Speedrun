import { describe, expect, it } from "vitest";
import type { CartesiaTake } from "../audio/cartesia.ts";
import type { CostEvent } from "../cost/cost-event.ts";
import { standInEmbedder } from "../model/stand-ins/embeddings.ts";
import { standInImageMaker } from "../model/stand-ins/images.ts";
import { createRecordedSearch } from "../model/stand-ins/search.ts";
import { standInVoice } from "../model/stand-ins/voice.ts";
import type { ModelDriverName } from "../model/types.ts";
import { sha256 } from "../run/inputs-hash.ts";
import { virtualClock } from "./clock.ts";
import { createToolLayer, type ToolLayer } from "./layer.ts";
import { ProviderError } from "./provider-error.ts";
import {
  embeddingTool,
  imageTool,
  PRICED_IMAGE,
  searchTool,
  speechTool,
  type Transcript,
  UnpricedImageSizeError,
  voiceTool,
} from "./services.ts";
import { oncePerRequest } from "./spend.ts";

const VOICE_MODEL = "sonic-3.6";
const TRANSCRIPT: Transcript = {
  words: [{ word: "maps", start: 0.1, end: 0.4 }],
  durationSec: 90,
};

type Flaky = <T>(answer: () => Promise<T>) => () => Promise<T>;

interface WrapperCase {
  name: string;
  wrap: (layer: ToolLayer, record: (e: CostEvent) => void, flaky: Flaky) => () => Promise<unknown>;
  expected: Partial<CostEvent>;
  gatewayUsd: number | null;
}

const CASES: WrapperCase[] = [
  {
    name: "search",
    wrap: (layer, record, flaky) => {
      const contents = JSON.stringify({
        format: "safe-fetch-pages-v1",
        queries: [["thematic maps", [{ url: "https://e.org", title: "t", text: "x" }]]],
      });
      const saved = createRecordedSearch(contents, sha256(contents));
      const search = searchTool(
        layer,
        flaky(() => saved("thematic maps")),
        record,
        {
          agent: "searcher",
          stage: "2",
        },
      );
      return () => search("thematic maps");
    },
    expected: {
      service: "search",
      agent: "searcher",
      stage: "2",
      vendor: "exa",
      model: "exa/search",
      unit: "request",
      quantity: 1,
    },
    gatewayUsd: 0.007,
  },
  {
    name: "voice",
    wrap: (layer, record, flaky) => {
      const text = "The bike chain turns the wheel.";
      const say = voiceTool(
        layer,
        flaky<CartesiaTake>(() => standInVoice(text)),
        record,
        { agent: null, stage: "5" },
        VOICE_MODEL,
      );
      return () => say(text);
    },
    expected: {
      service: "voice",
      agent: null,
      stage: "5",
      vendor: "cartesia",
      model: VOICE_MODEL,
      unit: "character",
      quantity: 31,
    },
    gatewayUsd: (31 * 49) / 1_250_000,
  },
  {
    name: "speech to text",
    wrap: (layer, record, flaky) => {
      const hear = speechTool(
        layer,
        flaky(async () => TRANSCRIPT),
        record,
        {
          agent: null,
          stage: "5",
        },
      );
      return () => hear("/audio/take.mp3");
    },
    expected: {
      service: "speech",
      agent: null,
      vendor: "openai",
      model: "openai/whisper-1",
      unit: "minute",
      quantity: 1.5,
    },
    gatewayUsd: 0.009,
  },
  {
    name: "images",
    wrap: (layer, record, flaky) => {
      const ask = { prompt: "a rainfall map", ...PRICED_IMAGE };
      const draw = imageTool(
        layer,
        flaky(() => standInImageMaker(ask)),
        record,
        {
          agent: null,
          stage: "5",
        },
      );
      return () => draw(ask);
    },
    expected: {
      service: "images",
      vendor: "openai",
      model: "openai/gpt-image-2",
      unit: "image",
      quantity: 1,
    },
    gatewayUsd: 0.041,
  },
  {
    name: "embeddings",
    wrap: (layer, record, flaky) => {
      const texts = ["a thematic map", "a road map"];
      const embed = embeddingTool(
        layer,
        flaky(async () => ({ vectors: await standInEmbedder(texts), inputTokens: 12 })),
        record,
        { agent: null, stage: "2" },
      );
      return () => embed(texts);
    },
    expected: {
      service: "embeddings",
      vendor: "openai",
      model: "openai/text-embedding-3-small",
      unit: "inputToken",
      quantity: 12,
      inputTokens: 12,
    },
    gatewayUsd: (12 * 0.02) / 1_000_000,
  },
];

function harness(driver: ModelDriverName, failFirst = 0) {
  const clock = virtualClock();
  const layer = createToolLayer({ driver, unknownPrice: "record", clock, random: () => 0 });
  const entries: CostEvent[] = [];
  const write = oncePerRequest()((event) => entries.push(event));
  let sent = 0;
  const flaky: Flaky = (answer) => async () => {
    sent += 1;
    if (sent <= failFirst) throw new ProviderError("vendor", 503, "unavailable");
    return answer();
  };
  return { layer, entries, write, flaky, sent: () => sent };
}

describe.each(CASES)("the $name wrapper", ({ wrap, expected, gatewayUsd }) => {
  it("writes one spend entry per call, each with its own request id", async () => {
    const { layer, entries, write, flaky } = harness("gateway");
    const call = wrap(layer, write, flaky);
    await call();
    await call();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ ...expected, driver: "gateway" });
    expect(new Set(entries.map((entry) => entry.requestId)).size).toBe(2);
  });

  it("counts a retried write of the same entry once", async () => {
    const { layer, entries, write, flaky } = harness("gateway");
    await wrap(
      layer,
      (event) => {
        write(event);
        write(event);
      },
      flaky,
    )();
    expect(entries).toHaveLength(1);
  });

  it("writes one entry for a call answered after a retried failure", async () => {
    const { layer, entries, write, flaky, sent } = harness("gateway", 2);
    await wrap(layer, write, flaky)();
    expect(sent()).toBe(3);
    expect(entries).toMatchObject([
      { outcome: "unresolved", usd: null },
      { outcome: "unresolved", usd: null },
      { outcome: "answered" },
    ]);
    expect(new Set(entries.map((e) => e.requestId)).size).toBe(3);
  });

  it("prices a gateway call from the price table, unknown (not 0) when it has no row", async () => {
    const { layer, entries, write, flaky } = harness("gateway");
    await wrap(layer, write, flaky)();
    if (gatewayUsd === null) expect(entries[0]?.usd).toBeNull();
    else expect(entries[0]?.usd).toBeCloseTo(gatewayUsd, 12);
  });

  it.each(["subscription-dev", "recorded"] as const)("prices a %s stand-in at $0", async (d) => {
    const { layer, entries, write, flaky } = harness(d);
    await wrap(layer, write, flaky)();
    expect(entries).toMatchObject([{ ...expected, driver: d, usd: 0 }]);
  });
});

describe("the image tool", () => {
  it("refuses a size the price table does not price, before anything is sent", async () => {
    const { layer, entries, write } = harness("gateway");
    let sent = 0;
    const draw = imageTool(
      layer,
      async (ask) => {
        sent += 1;
        return standInImageMaker(ask);
      },
      write,
      { agent: null, stage: "5" },
    );
    await expect(draw({ prompt: "a rainfall map", width: 64, height: 32 })).rejects.toBeInstanceOf(
      UnpricedImageSizeError,
    );
    expect(sent).toBe(0);
    expect(entries).toEqual([]);
  });
});
