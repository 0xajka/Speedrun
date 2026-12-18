import type { WebSearch } from "../model/stand-ins/search.ts";
import type { ModelRequest, ModelRunner } from "../model/types.ts";
import type { ToolLayer } from "../tools/layer.ts";
import { modelTool } from "../tools/model.ts";
import { cleanHits, hitsRecord, SEARCH_SYSTEM } from "./claude-search.ts";
import { webSearchPrompt, wrapUntrusted } from "./prompt.ts";
import { searchQuery } from "./query.ts";

const SEARCH_RESULTS = 10;

const ANSWER_SHAPE = [
  "Answer with JSON only, in this shape and nothing else:",
  '{"hits":[{"url":"https://...","title":"..."}]}',
].join("\n");

function jsonIn(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("web search: the searcher returned no JSON");
  return JSON.parse(text.slice(start, end + 1));
}

export function gatewaySearchRequest(raw: string, model: string): ModelRequest {
  const query = searchQuery.parse(raw);
  return {
    agent: "searcher",
    model,
    system: `${SEARCH_SYSTEM}\n${ANSWER_SHAPE}`,
    user: webSearchPrompt(wrapUntrusted("passage", query)),
    maxTokens: 2000,
    cacheSystem: true,
    label: "web search",
    webSearch: { query, results: SEARCH_RESULTS },
  };
}

export function gatewayWebSearch(layer: ToolLayer, runner: ModelRunner, model: string): WebSearch {
  return async (raw, record) => {
    const ask = modelTool(layer, runner, record ?? (() => {}));
    const reply = await ask(gatewaySearchRequest(raw, model));
    return cleanHits(hitsRecord.parse(jsonIn(reply.text)).hits);
  };
}
