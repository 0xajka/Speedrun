import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { transferItems } from "./transfer.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const question = {
  id: "q-one",
  objective: "o1",
  text: "How fast did the bike move?",
  answer: "Five miles per hour.",
};
const link = { id: question.id, atoms: ["a1", "a2", "a3"] };
function fixture(answers = [link], items = [question]) {
  const dir = mkdtempSync(join(tmpdir(), "verify-lesson-"));
  dirs.push(dir);
  writeJsonAtomic(join(dir, "02-holdout.json"), { format: "course-holdout-v1", items });
  writeJsonAtomic(join(dir, "03-coverage.json"), { answers });
  return dir;
}
const claims = [
  { id: "A#1", atom: "a1" },
  { id: "A#2", atom: "a2" },
  { id: "B#1", atom: "a3" },
];
function script(id: string, text: string, kind: "topic" | "recap" = "topic") {
  return { cell: { id, kind, screenedScriptSha256: sha256(text) }, text };
}
const speed = script("A", "Divide distance by time.");
const units = script("B", "Write the distance unit first.");
const sources = {
  transcripts: [script("AB", "Ready?", "recap"), units, speed, script("C", "Another topic.")],
};

it("joins coverage to distinct screened topics in claim order without the recap or unrelated scripts", () => {
  expect(transferItems(fixture(), claims, sources)).toEqual([
    {
      ...question,
      atoms: link.atoms,
      scripts: [
        { id: "A", text: speed.text },
        { id: "B", text: units.text },
      ],
    },
  ]);
});
it("fails closed on missing or ambiguous question identities", () => {
  for (const dir of [
    fixture([]),
    fixture([link, link]),
    fixture([{ ...link, id: "wrong" }]),
    fixture([link, { ...link, id: "other" }], [question, question]),
  ])
    expect(() => transferItems(dir, claims, sources)).toThrow(/missing or duplicate|missing atom/);
});
it("requires every atom in a multi-part answer to have a current transcript", () => {
  const dir = fixture();
  expect(() => transferItems(dir, claims.slice(1), sources)).toThrow(/no corresponding/);
  expect(() => transferItems(dir, claims, { transcripts: [speed] })).toThrow(/no corresponding/);
  expect(() => transferItems(dir, claims, { transcripts: [speed, units, units] })).toThrow(
    /duplicate/,
  );
  expect(() =>
    transferItems(dir, claims, { transcripts: [speed, { ...units, text: "A change." }] }),
  ).toThrow(/unscreened/);
});
it("rejects a copied hidden task anywhere, even in an ungraded recap", () => {
  const transcripts = [
    speed,
    units,
    script("intro", "Review. How FAST did the bike move!", "recap"),
  ];
  expect(() => transferItems(fixture(), claims, { transcripts })).toThrow(
    /repeats a hidden question/,
  );
});

it("rejects a coverage link to a misconception in a valid transcript", () => {
  const refs = claims.map((ref, i) => (i === 0 ? { ...ref, role: "misconception" as const } : ref));
  expect(() => transferItems(fixture(), refs, sources)).toThrow(/no corresponding/);
});
