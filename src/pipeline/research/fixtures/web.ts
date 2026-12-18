import { html } from "parse5";
import { z } from "zod";
import type { SearchHit, WebSearch } from "../../model/stand-ins/search.ts";
import { queryKey, SearchRecordingMissError } from "../../model/stand-ins/search.ts";
import type { RecordCost } from "../../tools/layer.ts";
import { cleanLink, type PageRead, type PageReader } from "../page.ts";

import { searchQuery } from "../query.ts";

import { pageReadRecord, searchHit } from "../web-records.ts";

const webFile = z.object({
  version: z.literal(2).optional(),
  searches: z.record(z.string(), z.array(searchHit)),
  pages: z.record(z.string(), pageReadRecord),
});

export interface WebRecording {
  readonly searches: ReadonlyMap<string, readonly SearchHit[]>;
  readonly pages: ReadonlyMap<string, PageRead>;
}

class PageRecordingMissError extends Error {
  readonly retryable = false;

  constructor(link: string) {
    super(`recorded pages: no saved page for ${link}`);
    this.name = "PageRecordingMissError";
  }
}

const admittedHits = (hits: readonly SearchHit[]) =>
  hits.flatMap((hit) => {
    const url = cleanLink(hit.url);
    return url === null ? [] : [{ ...hit, url }];
  });

function checkedRead(link: string, read: PageRead): PageRead {
  const storedLink = cleanLink(read.kind === "page" ? read.page.link : read.link);
  if (storedLink !== link)
    return { kind: "unreadable", link, reason: "recorded page address does not match" };
  return read.kind === "page" ? { ...read, page: { ...read.page, link } } : { ...read, link };
}

function admittedPages(rawPages: WebRecording["pages"]) {
  const pages = new Map<string, PageRead>();
  for (const [raw, read] of rawPages) {
    const link = cleanLink(raw);
    if (link !== null) pages.set(link, checkedRead(link, read));
  }
  return pages;
}

function admitRecording(recording: WebRecording): WebRecording {
  const pages = admittedPages(recording.pages);
  const searches = new Map<string, SearchHit[]>();
  for (const [query, hits] of recording.searches) {
    if (searchQuery.safeParse(query).success) searches.set(query, admittedHits(hits));
  }
  return { pages, searches };
}

export function parseWebRecording(text: string): WebRecording {
  const parsed = webFile.parse(JSON.parse(text));
  const admitted = admitRecording({
    searches: new Map(Object.entries(parsed.searches)),
    pages: new Map(Object.entries(parsed.pages)),
  });
  const pages = new Map(admitted.pages);
  if (parsed.version === undefined) {
    for (const [link, read] of pages) {
      if (read.kind !== "page" || (read.page.title === null && read.page.publishedAt === null))
        continue;
      const text = read.page.text.replace(
        /<!--[\s\S]*?-->|<\/?([A-Za-z][\w-]*)(?:\s+[^<>]*)?\/?>/g,
        (tag, name: string | undefined) =>
          name === undefined || html.getTagID(name.toLowerCase()) !== html.TAG_ID.UNKNOWN
            ? ""
            : tag,
      );
      pages.set(link, { ...read, page: { ...read.page, text } });
    }
  }
  return { searches: admitted.searches, pages };
}

const sortedEntries = <T>(map: ReadonlyMap<string, T>) =>
  Object.fromEntries([...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

export function serializeWebRecording(recording: WebRecording): string {
  const admitted = admitRecording(recording);
  const file = {
    version: 2,
    searches: sortedEntries(admitted.searches),
    pages: sortedEntries(admitted.pages),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

function admittedReader(
  readPage: PageReader,
  observe?: (link: string, read: PageRead) => void,
): PageReader {
  return async (raw) => {
    const link = cleanLink(raw);
    if (link === null) return { kind: "unreadable", link: "", reason: "address refused" };
    const read = checkedRead(link, await readPage(link));
    observe?.(link, read);
    return read;
  };
}

export function createRecordedReader(
  pages: ReadonlyMap<string, PageRead>,
  fallback?: PageReader,
  observe?: (link: string) => void,
): PageReader {
  const admitted = admittedPages(pages);
  return admittedReader(async (link) => {
    const read = admitted.get(link);
    if (read !== undefined) return read;
    if (fallback) return fallback(link);
    throw new PageRecordingMissError(link);
  }, observe);
}

export function recordedSearch(searches: WebRecording["searches"]): WebSearch {
  return async (query) => {
    const hits = searches.get(queryKey(searchQuery.parse(query)));
    if (!hits) throw new SearchRecordingMissError(query);
    return admittedHits([...hits]);
  };
}

export function recordedWeb(recording: WebRecording) {
  const reads: string[] = [];
  return {
    search: recordedSearch(recording.searches),
    readPage: createRecordedReader(recording.pages, undefined, (link) => reads.push(link)),
    reads,
  };
}

export function captureWeb(search: WebSearch, readPage: PageReader) {
  const searches = new Map<string, SearchHit[]>();
  const pages = new Map<string, PageRead>();
  return {
    search: async (query: string, record?: RecordCost) => {
      const hits = admittedHits(await search(searchQuery.parse(query), record));
      searches.set(query.trim().toLowerCase().replace(/\s+/g, " "), hits);
      return hits;
    },
    readPage: admittedReader(readPage, (link, read) => pages.set(link, read)),
    recording: (): WebRecording => ({ searches, pages }),
  };
}
