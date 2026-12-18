import { type Metered, meter } from "../atoms/deps.ts";
import { compareText, type Objective } from "../atoms/library.ts";
import { joinCalls } from "../tools/join-calls.ts";
import { pickResults, planQuestions, type Question, writeQueries } from "./agents.ts";
import { evidenceOf, improved, meetsBar } from "./evidence.ts";
import type { EvidenceKind } from "./records.ts";
import {
  createSession,
  type DroppedPage,
  type KeptSource,
  type ObjectiveStatus,
  type ResearchDeps,
  type ResearchInput,
  type ResearchRun,
  type Session,
} from "./session.ts";
import { takeAll } from "./sources.ts";

export type { KeptSource, ResearchDeps, ResearchRun, StoredPage } from "./session.ts";
export { reusedSource } from "./sources.ts";

async function pickForQuestion(
  session: Session,
  question: Question,
  tried: string[],
): Promise<string[]> {
  const queries = await writeQueries(session.brief, question, tried, session.metered);
  tried.push(...queries);
  const hits = (await joinCalls(queries.map((query) => session.search(query)))).flat();
  return pickResults(
    session.brief,
    question,
    hits.map((hit) => ({ link: hit.url, title: hit.title })),
    session.metered,
  );
}

interface Track {
  readonly objective: Objective;
  readonly questions: readonly Question[];
  readonly tried: Map<Question, string[]>;
  readonly sources: Set<string>;
  empty: number;
  rounds: number;
  status: ObjectiveStatus | null;
}

const evidenceFor = (session: Session, track: Track) =>
  evidenceOf([...track.sources].flatMap((link) => session.kept.get(link) ?? []));

async function pickForTrack(session: Session, track: Track, question: Question) {
  const tried = track.tried.get(question) ?? [];
  track.tried.set(question, tried);
  const links = await pickForQuestion(session, question, tried);
  for (const link of links) {
    const kinds = session.kinds.get(link) ?? new Set<EvidenceKind>();
    kinds.add(question.evidenceKind);
    session.kinds.set(link, kinds);
  }
  return links;
}

function creditSources(session: Session, track: Track, links: readonly string[]) {
  for (const link of links) {
    const outcome = session.outcomes.get(link);
    const original = outcome?.kind === "dropped" ? outcome.duplicateOf : link;
    if (!original || !session.kept.has(original)) continue;
    track.sources.add(original);
    if (original !== link) {
      const kinds = session.kinds.get(original);
      for (const kind of session.kinds.get(link) ?? []) kinds?.add(kind);
    }
  }
}

async function searchRound(session: Session, tracks: readonly Track[]) {
  const picked = await joinCalls(
    tracks.map(async (track) => {
      const links = await joinCalls(
        track.questions.map((question) => pickForTrack(session, track, question)),
      );
      return { track, links: links.flat() };
    }),
  );
  const fresh = [...new Set(picked.flatMap((item) => item.links))]
    .filter((link) => !session.outcomes.has(link))
    .sort(compareText);
  await takeAll(session, fresh);
  for (const { track, links } of picked) {
    track.rounds += 1;
    const before = evidenceFor(session, track);
    creditSources(session, track, links);
    const after = evidenceFor(session, track);
    track.empty = improved(before, after) ? 0 : track.empty + 1;
    if (meetsBar(after) && track.empty >= 1) track.status = "enough";
    else if (!meetsBar(after) && track.empty >= 2) track.status = "thin";
  }
}

export async function researchCourse(
  input: ResearchInput,
  deps: ResearchDeps,
  metered: Metered = meter(deps),
): Promise<ResearchRun> {
  const session = createSession(input, deps, metered);
  const questions = input.questions ?? (await planQuestions(input.brief, metered));
  const objectives = [...new Map(questions.map((q) => [q.objective.label, q.objective])).values()];
  const tracks: Track[] = objectives.map((objective) => ({
    objective,
    questions: questions.filter((question) => question.objective.label === objective.label),
    tried: new Map(),
    sources: new Set(),
    empty: 0,
    rounds: 0,
    status: null,
  }));
  while (tracks.some((track) => track.status === null)) {
    await searchRound(
      session,
      tracks.filter((track) => track.status === null),
    );
  }
  const objectivesOf = (link: string) =>
    tracks.filter((track) => track.sources.has(link)).map((track) => track.objective.label);
  const sources: KeptSource[] = [];
  const dropped: DroppedPage[] = [];
  for (const [link, taken] of [...session.outcomes].sort(([a], [b]) => compareText(a, b))) {
    if (taken.kind === "kept")
      sources.push({
        ...taken.source,
        objectives: objectivesOf(link),
        evidenceKinds: [...(session.kinds.get(link) ?? [])].sort(compareText),
      });
    else dropped.push({ link, reason: taken.reason });
  }
  return {
    sources,
    dropped,
    objectives: tracks.map((track) => ({
      objective: track.objective,
      status: track.status ?? "thin",
      sources: [...track.sources],
      rounds: track.rounds,
    })),
    fetched: [...session.fetched].sort(compareText),
    verdicts: session.verdicts,
    costs: metered.costs,
  };
}
