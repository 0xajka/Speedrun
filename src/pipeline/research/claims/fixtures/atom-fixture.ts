import { type Script, scriptedDeps } from "../../../atoms/fixtures/scripted.ts";
import { buildLibrary } from "../../../atoms/library.ts";
import type { ModelRequest } from "../../../model/types.ts";
import { BRIEF, sentences } from "../../fixtures/scripted-web.ts";
import type { ResearchDeps } from "../../session.ts";
import type { AtomClaim, AtomResearchInput, AtomSource } from "../atom-types.ts";

export const PRIMARY = "Maize cultivation reached Europe after 1492.";
export const SUPPORT = "European farmers began growing maize after the voyages of 1492.";
export const ALTERNATE =
  "The first maize crops grown on European soil date to the years following 1492.";
export const AGAINST = "Some records date maize cultivation in Europe to 1480.";
export const CONTEXT = "The location of a farm matters for the production of maize.";
export const COURSE_LINK = "https://example.edu/history/maize";
export const SECOND_LINK = "https://archive.org/history";
export const THIRD_LINK = "https://agronomy.gov/crops";
export const CLAIM: AtomClaim = {
  id: "intro",
  topic: "Columbian Exchange",
  kind: "fact",
  statement: "Europeans first grew maize after 1492.",
  quote: PRIMARY,
  passageId: "body1",
  madeBy: "anthropic",
  embedding: [1, 0],
};

interface Article {
  link: string;
  text: string;
  metadata?: Partial<AtomSource>;
  embedding?: number[];
}

export function example(
  others: Article[] = [],
  primary: Partial<AtomSource> = {},
): AtomResearchInput {
  const articles = [{ link: COURSE_LINK, text: PRIMARY, metadata: primary }, ...others];
  const sources: AtomSource[] = articles.map(({ link, metadata }, i) => ({
    id: `source${i + 1}`,
    link,
    origin: "web",
    title: `Textbook ${i + 1}`,
    tier: 2,
    publishedAt: "2024-04-11",
    ...metadata,
  }));
  const passages = articles.map(({ text, embedding }, i) => ({
    id: `body${i + 1}`,
    sourceId: `source${i + 1}`,
    position: 0,
    text,
    embedding: embedding ?? null,
  }));
  return {
    brief: BRIEF,
    library: buildLibrary(sources, passages, new Set()),
    sources: new Map(sources.map((source) => [source.id, source])),
    claims: [CLAIM],
    limits: { maxSearches: 0 },
  };
}

export function judge(request: ModelRequest) {
  const findings = request.user
    .split(/^Passage /mu)
    .slice(2)
    .map((text) => {
      const passage = text.match(/^p\d+/u)?.[0];
      if (text.includes(AGAINST))
        return { passage, relation: "contradicts", quote: AGAINST, reason: "1480 precedes 1492." };
      if (text.includes(SUPPORT) || text.includes(ALTERNATE))
        return {
          passage,
          relation: "supports",
          quote: text.includes(SUPPORT) ? SUPPORT : ALTERNATE,
          reason: "It specifies the start date.",
        };
      return { passage, relation: "insufficient", quote: "", reason: "No start date appears." };
    });
  return { primary: "supports", reason: "The quoted words cover the claim.", findings };
}

export function offline(script: Script = (request) => ({ record: judge(request) })) {
  const made = scriptedDeps(script);
  const deps: ResearchDeps = {
    ...made.deps,
    search: async () => {
      throw new Error("offline: unexpected search");
    },
    readPage: async () => {
      throw new Error("offline: unexpected page read");
    },
    now: () => new Date("2026-12-11T00:00:00Z"),
  };
  return { deps, asked: made.asked };
}

export const page = (link: string, words: string) => ({
  kind: "page" as const,
  page: {
    link,
    title: "Agricultural history",
    text: `${words} ${sentences("farming", 10)}`,
    publishedAt: "2020-01-01",
  },
});
