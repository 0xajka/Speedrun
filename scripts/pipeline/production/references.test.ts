import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import type { WebRecording } from "../../../src/pipeline/research/fixtures/web.ts";
import { writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { cite } from "./citation.test-support.ts";
import { bindReferences, verifyReferences } from "./references.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const claim = "A rectangle has four right angles.";
const fact = { id: "shape#1", statement: claim };
const hash = "course-hash";

function packet() {
  const dir = mkdtempSync(join(tmpdir(), "cite-"));
  dirs.push(dir);
  const a = cite("school.edu", claim, "library");
  const b = cite("math.org", "Each of the four angles of a rectangle is a right angle.", "search");
  const pages = new Map([a, b].map(({ page }) => [page.link, { kind: "page" as const, page }]));
  const recording: WebRecording = { pages, searches: new Map() };
  const bindings = [{ ...fact, atom: "abc" }];
  const atom = {
    id: "abc",
    kind: "definition",
    statement: claim,
    admitted: true,
    status: "corroborated",
    checkedBy: "stand-in",
    primary: a.citation,
    evidence: [
      { ...b.citation, relation: "supports", reason: "All four angles are right angles." },
    ],
  };
  return {
    atom,
    bindings,
    b,
    pages,
    verify(requireBackup = false) {
      writeJsonAtomic(join(dir, "04-lineage.json"), {
        format: "course-lineage-v1",
        courseHash: hash,
        bindings,
      });
      writeJsonAtomic(join(dir, "03-evidence.json"), {
        format: "atom-evidence-v1",
        summary: { minPublishers: 2, requireBackup },
        atoms: [atom],
      });
      return verifyReferences(dir, hash, recording);
    },
  };
}
it("checks original passage offsets and joins topic and recap references only once", () => {
  const data = packet();
  const verified = data.verify();
  expect(verified).toMatchObject([
    { ...fact, atom: "abc", publishers: ["school.edu", "math.org"] },
  ]);
  expect(bindReferences([fact, fact], verified)).toEqual(verified);
  expect(() => bindReferences([], verified)).toThrow(/different claims/);
  expect(() => bindReferences([{ ...fact, statement: "Different" }], verified)).toThrow(
    /unmatched/,
  );
  expect(() => bindReferences([fact, { ...fact, statement: "Different" }], verified)).toThrow(
    /two statements/,
  );
});
it("keeps externally provided facts visibly separate from researched claims", () => {
  expect(bindReferences([fact], null)).toEqual([
    { ...fact, atom: null, checkedBy: null, sources: [], publishers: [] },
  ]);
});
it("blocks a changed offset even when the quote occurs elsewhere on the page", () => {
  const p = packet();
  p.atom.primary.start--;
  p.atom.primary.end--;
  expect(p.verify).toThrow(/quote mismatch/);
});
it("checks the page text on disk even if the claim and passage identifiers agree", () => {
  const p = packet();
  p.b.page.text += " A different revision.";
  expect(p.verify).toThrow(/mismatch/);
});
it("does not use a source request or an excerpt as proof of a saved page", () => {
  const p = packet();
  p.pages.clear();
  expect(p.verify).toThrow(/missing recorded page/);
});
it("rejects contradictory evidence, missing admission and duplicate bindings", () => {
  const p = packet();
  p.atom.admitted = false;
  expect(p.verify).toThrow(/unresolved/);
  p.atom.admitted = true;
  p.atom.evidence.forEach((e) => {
    e.relation = "contradicts";
  });
  expect(p.verify).toThrow(/unresolved/);
  p.bindings.push({ ...fact, atom: "abc" });
  expect(p.verify).toThrow(/duplicate/);
});
it("requires eligible publisher domains in addition to the admission decision", () => {
  const p = packet();
  p.atom.primary.tier = 4;
  expect(p.verify).toThrow(/insufficient/);
});
it("rechecks the requested backup policy before treating a citation packet as verified", () => {
  const p = packet();
  expect(() => p.verify(true)).toThrow(/insufficient/);
  const c = cite("press.ac.uk", "Each interior angle is ninety degrees in a rectangle.", "search");
  p.pages.set(c.page.link, { kind: "page", page: c.page });
  p.atom.evidence.push({
    ...c.citation,
    relation: "supports",
    reason: "A right angle measures ninety degrees.",
  });
  expect(p.verify(true)[0]?.publishers).toHaveLength(3);
});

it("rejects a misconception recorded as a fact even with corroborating sources", () => {
  const p = packet();
  p.atom.kind = "misconception";
  expect(p.verify).toThrow(/incorrect teaching role/);
});

it("keeps corrections out of the published facts and rejects them as narration", () => {
  const verified = packet().verify();
  const [source] = verified;
  if (!source) throw new Error("Missing verified source");
  const correction = {
    ...source,
    id: "shape#misconception",
    atom: "def",
    statement: "A rectangle must be square.",
    role: "misconception" as const,
  };
  const records = [...verified, correction];
  expect(bindReferences([fact], records)).toEqual(verified);
  expect(() => bindReferences([fact, correction], records)).toThrow(/different claims/);
});
