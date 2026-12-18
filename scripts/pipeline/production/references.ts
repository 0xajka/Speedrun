import { join } from "node:path";
import { z } from "zod";
import { ATOM_KINDS } from "../../../contracts/course/kinds.ts";
import { dependencies, supportFor } from "../../../src/pipeline/research/claims/support.ts";
import {
  cleanPageText,
  fingerprintOf,
  splitPassages,
} from "../../../src/pipeline/research/clean.ts";
import type { WebRecording } from "../../../src/pipeline/research/fixtures/web.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import type { Fact } from "../../../src/pipeline/video/motion/timeline.ts";

const id = z.string().min(1);
const citation = z.object({
  link: id,
  title: z.string().nullable(),
  tier: z.int().min(1).max(4),
  publishedAt: z.string().nullable(),
  fetchedAt: z.string().nullable(),
  origin: z.enum(["library", "search"]),
  passageId: id,
  fingerprint: id,
  quote: id,
  start: z.int().nonnegative(),
  end: z.int().positive(),
});
const review = z.object({
  id,
  kind: z.enum(ATOM_KINDS),
  statement: z.string(),
  status: z.enum(["corroborated", "contradicted", "insufficient"]),
  admitted: z.boolean(),
  checkedBy: id.nullable(),
  primary: citation.nullable(),
  evidence: z.array(citation.extend({ relation: z.enum(["supports", "contradicts"]), reason: id })),
});
const research = z.object({
  format: z.literal("atom-evidence-v1"),
  summary: z.object({ minPublishers: z.int().min(2), requireBackup: z.boolean().default(false) }),
  atoms: z.array(review),
});
const lineage = z.object({
  format: z.literal("course-lineage-v1"),
  courseHash: id,
  bindings: z.array(
    z.object({ id, atom: id, statement: id, role: z.literal("misconception").optional() }),
  ),
});

type Citation = z.infer<typeof citation>;
type Review = z.infer<typeof review>;

function quoteChecker(recording: WebRecording) {
  const cache = new Map<string, ReturnType<typeof splitPassages>>();
  return (c: Citation) => {
    const key = `${c.origin}:${c.link}`;
    let passages = cache.get(key);
    if (!passages) {
      const read = recording.pages.get(c.link);
      if (read?.kind !== "page" || read.page.link !== c.link)
        throw new Error(`sources: missing recorded page ${c.link}`);
      const text = c.origin === "search" ? cleanPageText(read.page.text).text : read.page.text;
      passages = splitPassages(text);
      cache.set(key, passages);
    }
    const i = Number(c.passageId.slice(c.link.length + 1));
    const passage = passages[i];
    if (
      c.passageId !== `${c.link}#${i}` ||
      !passage ||
      passage.suspect ||
      fingerprintOf(passage.text) !== c.fingerprint ||
      c.end - c.start !== c.quote.length ||
      passage.text.slice(c.start, c.end) !== c.quote
    )
      throw new Error(`sources: passage or quote mismatch for ${c.passageId}`);
  };
}

function approved(atom: Review) {
  if (
    !atom.admitted ||
    atom.status !== "corroborated" ||
    !atom.primary ||
    !atom.checkedBy ||
    atom.evidence.some((e) => e.relation !== "supports")
  )
    throw new Error(`sources: unresolved claim ${atom.id}`);
  const sources = [atom.primary, ...atom.evidence];
  if (new Set(sources.map((s) => s.fingerprint)).size !== sources.length)
    throw new Error(`sources: repeated passage for ${atom.id}`);
  return { ...atom, primary: atom.primary, checkedBy: atom.checkedBy, sources };
}

export function publicationImpact(dir: string, omitted: readonly string[]) {
  const data = research.parse(readJsonFile(join(dir, "03-evidence.json")));
  const claims = data.atoms.filter((a) => a.admitted).map(approved);
  return {
    requireBackup: data.summary.requireBackup,
    ...dependencies(claims, data.summary.minPublishers, omitted),
  };
}

function acceptedSources(
  atom: Review,
  policy: z.infer<typeof research>["summary"],
  check: (c: Citation) => void,
) {
  const { sources, checkedBy } = approved(atom);
  const { sufficient, publishers, removalsToFail } = supportFor(
    atom.kind,
    sources,
    policy.minPublishers,
  );
  if (!sufficient || (policy.requireBackup && removalsToFail < 2))
    throw new Error(`sources: insufficient independent support for ${atom.id}`);
  for (const source of sources) check(source);
  return { checkedBy, publishers, sources };
}

export function verifyReferences(dir: string, courseHash: string, recording: WebRecording) {
  const line = lineage.parse(readJsonFile(join(dir, "04-lineage.json")));
  if (line.courseHash !== courseHash)
    throw new Error("sources: the course changed after organization");
  const data = research.parse(readJsonFile(join(dir, "03-evidence.json")));
  const byId = new Map(data.atoms.map((a) => [a.id, a]));
  const linked = new Set(line.bindings.map((b) => b.atom));
  const bindingIds = new Set(line.bindings.map((b) => b.id));
  if (
    byId.size !== data.atoms.length ||
    linked.size !== line.bindings.length ||
    bindingIds.size !== linked.size
  )
    throw new Error("sources: duplicate atom or binding");
  const check = quoteChecker(recording);
  return line.bindings.map(({ id, atom, statement, role }) => {
    const evidence = byId.get(atom);
    if (!evidence || evidence.statement !== statement)
      throw new Error(`sources: altered or missing claim ${atom}`);
    if ((evidence.kind === "misconception") !== (role === "misconception"))
      throw new Error(`sources: incorrect teaching role for ${atom}`);
    const support = acceptedSources(evidence, data.summary, check);
    return { id, atom, statement, ...(role && { role }), ...support };
  });
}

export function bindReferences(
  facts: readonly Fact[],
  verified: ReturnType<typeof verifyReferences> | null,
) {
  const unique = new Map<string, Fact>();
  for (const fact of facts) {
    const previous = unique.get(fact.id);
    if (previous && previous.statement !== fact.statement)
      throw new Error(`sources: two statements for ${fact.id}`);
    unique.set(fact.id, fact);
  }
  if (!verified)
    return [...unique.values()].map((f) => ({
      ...f,
      atom: null,
      checkedBy: null,
      publishers: [],
      sources: [],
    }));
  const claims = verified.filter((item) => item.role !== "misconception");
  if (claims.length !== unique.size)
    throw new Error("sources: narration and organization cover different claims");
  for (const binding of claims) {
    if (unique.get(binding.id)?.statement !== binding.statement)
      throw new Error(`sources: unmatched narration for ${binding.id}`);
  }
  return claims;
}
