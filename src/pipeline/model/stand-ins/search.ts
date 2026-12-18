import { z } from "zod";
import { sha256 } from "../../run/inputs-hash.ts";
import type { RecordCost } from "../../tools/layer.ts";

const page = z.object({ url: z.url({ protocol: /^https$/ }), title: z.string(), text: z.string() });
const recording = z.object({
  format: z.literal("safe-fetch-pages-v1"),
  queries: z.array(z.tuple([z.string(), z.array(page)])),
});

export type SearchHit = z.infer<typeof page>;
export type WebSearch = (query: string, record?: RecordCost) => Promise<SearchHit[]>;

export class SearchRecordingMissError extends Error {
  readonly retryable = false;

  constructor(query: string) {
    super(`recorded search: no saved pages for "${query}"`);
    this.name = "SearchRecordingMissError";
  }
}

export const queryKey = (query: string): string => query.trim().toLowerCase().replace(/\s+/g, " ");

export function createRecordedSearch(contents: string, trustedCaptureSha256: string): WebSearch {
  if (typeof contents !== "string" || sha256(contents) !== trustedCaptureSha256) {
    throw new Error("createRecordedSearch: recording does not match the pinned safe-fetch capture");
  }
  const pages = new Map(recording.parse(JSON.parse(contents)).queries);
  return async (query) => {
    const hits = pages.get(queryKey(query));
    if (!hits) throw new SearchRecordingMissError(query);
    return hits.map((hit) => ({ ...hit }));
  };
}
