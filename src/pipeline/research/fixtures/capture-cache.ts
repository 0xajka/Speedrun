import { existsSync, readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createRecordedDriver, type Recording } from "../../model/drivers/recorded.ts";
import { parseRecording } from "../../model/recording-file.ts";
import { SearchRecordingMissError, type WebSearch } from "../../model/stand-ins/search.ts";
import type { ModelRunner } from "../../model/types.ts";
import type { PageReader } from "../page.ts";
import {
  createRecordedReader,
  parseWebRecording,
  recordedSearch,
  type WebRecording,
} from "./web.ts";

const LIMITED = /\b429\b|rate.?limit|cooling down|overloaded/i;
const LIMIT_WAIT_MS = 65_000;

export function patient<A, R>(work: (input: A) => Promise<R>): (input: A) => Promise<R> {
  return async (input) => {
    for (;;) {
      try {
        return await work(input);
      } catch (error) {
        if (!isLimited(error)) throw error;
        const message = error instanceof Error ? error.message : String(error);
        console.error(`capture: rate limited, waiting ${LIMIT_WAIT_MS / 1000} s: ${message}`);
        await delay(LIMIT_WAIT_MS);
      }
    }
  };
}

const isLimited = (error: unknown) =>
  LIMITED.test(error instanceof Error ? error.message : String(error));

export function standInWhenLimited<A, R>(
  first: (input: A) => Promise<R>,
  standIn: (input: A) => Promise<R>,
): (input: A) => Promise<R> {
  return async (input) => {
    try {
      return await first(input);
    } catch (error) {
      if (!isLimited(error)) throw error;
      console.error("capture: rate limited, asking the stand-in model instead");
      return standIn(input);
    }
  };
}

export function savedModelAnswers(path: string): Recording {
  return existsSync(path) ? parseRecording(readFileSync(path, "utf8")) : new Map();
}

export function savedWeb(path: string): WebRecording {
  return existsSync(path)
    ? parseWebRecording(readFileSync(path, "utf8"))
    : { searches: new Map(), pages: new Map() };
}

const noReplayHook = () => {};

export function savedFirst(
  saved: Recording,
  live: ModelRunner,
  onReplay: () => void = noReplayHook,
): ModelRunner {
  const replay = createRecordedDriver(saved);
  return async (request) => {
    let answer: Awaited<ReturnType<ModelRunner>>;
    try {
      answer = await replay(request);
    } catch {
      return live(request);
    }
    onReplay();
    return answer;
  };
}

export function savedSearchFirst(
  saved: WebRecording,
  live: WebSearch,
  onReplay: () => void = noReplayHook,
): WebSearch {
  const replay = recordedSearch(saved.searches);
  return async (query, record) => {
    let hits: Awaited<ReturnType<WebSearch>>;
    try {
      hits = await replay(query);
    } catch (error) {
      if (!(error instanceof SearchRecordingMissError)) throw error;
      return live(query, record);
    }
    onReplay();
    return hits;
  };
}

export const savedPagesFirst = (saved: WebRecording, live: PageReader): PageReader =>
  createRecordedReader(saved.pages, live);
