import { joinCalls } from "../tools/join-calls.ts";
import { gradePage } from "./agents.ts";
import { cleanPageText, fingerprintOf, splitPassages, unreadableReason } from "./clean.ts";
import { cleanLink, domainOf, isVideoPage } from "./page.ts";
import type { GradeRecord } from "./records.ts";
import type { KeptSource, Session, StoredPage, Taken } from "./session.ts";

interface Graded {
  readonly kind: "graded";
  readonly link: string;
  readonly domain: string;
  readonly title: string | null;
  readonly publishedAt: string | null;
  readonly fingerprint: string;
  readonly text: string;
  readonly grade: GradeRecord;
}

type Read =
  | Graded
  | { readonly kind: "reused"; readonly page: StoredPage }
  | { readonly kind: "dropped"; readonly reason: string };

const graded = (tier: string) => (tier === "none" ? null : Number(tier));
async function read(session: Session, link: string, known: StoredPage | null): Promise<Read> {
  if (known !== null) {
    return cleanLink(known.link) === link
      ? { kind: "reused", page: { ...known, link } }
      : { kind: "dropped", reason: "stored page address does not match" };
  }
  session.fetched.push(link);
  const fetched = await session.deps.readPage(link);
  if (fetched.kind === "unreadable") return { kind: "dropped", reason: fetched.reason };
  if (cleanLink(fetched.page.link) !== link)
    return { kind: "dropped", reason: "read page address does not match" };
  const page = cleanPageText(fetched.page.text);
  const unreadable = unreadableReason(page.text);
  if (unreadable !== null) return { kind: "dropped", reason: unreadable };
  const domain = domainOf(link);
  const { title, publishedAt } = fetched.page;
  const grade = await gradePage(
    session.brief,
    { link, title, publishedAt, text: page.text },
    session.metered,
  );
  const fingerprint = fingerprintOf(page.text);
  return {
    kind: "graded",
    link,
    domain,
    title,
    publishedAt,
    fingerprint,
    text: fetched.page.text,
    grade,
  };
}

function judged(session: Session, page: Graded): Taken {
  const tier = session.verdicts.get(page.domain) ?? graded(page.grade.tier);
  if (tier === null) {
    return { kind: "dropped", reason: `below the trust ladder: ${page.grade.reason}` };
  }
  if (!session.verdicts.has(page.domain)) session.verdicts.set(page.domain, tier);
  if (!page.grade.relevant)
    return { kind: "dropped", reason: `not relevant: ${page.grade.reason}` };
  return {
    kind: "kept",
    source: {
      link: page.link,
      domain: page.domain,
      title: page.title,
      tier,
      publishedAt: page.publishedAt,
      fetchedAt:
        session.deps.driver === "recorded" && !session.deps.now
          ? null
          : session.now().toISOString(),
      fingerprint: page.fingerprint,
      reused: false,
      passages: [],
    },
  };
}

export function reusedSource(page: StoredPage): Omit<KeptSource, "objectives" | "evidenceKinds"> {
  return {
    ...page,
    domain: domainOf(page.link),
    reused: true,
    passages: page.passages.map((passage) => {
      const body = cleanPageText(passage.text);
      const heading = passage.heading === null ? null : cleanPageText(passage.heading);
      return {
        ...passage,
        text: body.text,
        heading: heading?.text ?? null,
        suspect: body.suspect || heading?.suspect === true,
      };
    }),
  };
}

function takeRead(session: Session, outcome: Read): Taken {
  if (outcome.kind === "graded") return judged(session, outcome);
  if (outcome.kind === "reused") return { kind: "kept", source: reusedSource(outcome.page) };
  return outcome;
}

export async function takeAll(session: Session, links: readonly string[]): Promise<void> {
  const readable = links.filter((link) => {
    if (!isVideoPage(link)) return true;
    session.outcomes.set(link, { kind: "dropped", reason: "a video page is not a source" });
    return false;
  });
  if (!readable.length) return;
  const { input } = session;
  const pages = "knownPages" in input ? await input.knownPages(readable) : null;
  const reads = await joinCalls(
    readable.map(async (link) => {
      const page =
        "known" in input ? await input.known(link) : (pages?.get(cleanLink(link) ?? link) ?? null);
      return read(session, link, page);
    }),
  );
  const texts = new Map<string, string>();
  readable.forEach((link, index) => {
    const outcome = reads[index];
    if (outcome === undefined) return;
    const taken = takeRead(session, outcome);
    if (taken.kind === "kept") {
      const twin = session.fingerprints.claim(taken.source.fingerprint, link);
      if (twin !== undefined) {
        session.outcomes.set(link, {
          kind: "dropped",
          reason: `the same page as ${twin}`,
          duplicateOf: twin,
        });
        return;
      }
      if (outcome.kind === "graded") texts.set(link, outcome.text);
      else session.kept.set(link, taken.source);
    }
    session.outcomes.set(link, taken);
  });
  const split = [...texts].map(([link, text]) => ({ link, passages: splitPassages(text) }));
  const all = split.flatMap((page) => page.passages.map((passage) => passage.text));
  const vectors = all.length === 0 ? [] : await session.metered.embed(all);
  let at = 0;
  for (const page of split) {
    const taken = session.outcomes.get(page.link);
    if (taken?.kind !== "kept") continue;
    const passages = page.passages.map((passage) => {
      const embedding = vectors[at] ?? [];
      at += 1;
      return { ...passage, embedding };
    });
    const source = { ...taken.source, passages };
    session.outcomes.set(page.link, { kind: "kept", source });
    session.kept.set(page.link, source);
  }
}
