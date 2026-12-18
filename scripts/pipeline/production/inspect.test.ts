import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, expect, it } from "vitest";
import { writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { productionArgs } from "./args.ts";
import { cite } from "./citation.test-support.ts";
import { inspectProduction } from "./inspect.ts";
import { runInWorkspace } from "./workspace.ts";

const folders: string[] = [];
afterEach(() => {
  for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const fact = { id: "hi#1", atom: "a-123", statement: "Six outcomes." };
const shot = { cell: "hi", sources: [fact.id], firstFrame: 0, lastFrame: 23, reveal: null };
const index = {
  format: "lesson-index-v1",
  source: "researched",
  fps: 24,
  frames: 48,
  parts: [{ id: "hi" }],
  facts: [fact],
  shots: [shot, { ...shot, firstFrame: 24, lastFrame: 47, reveal: 1.51 }],
};
async function sample(assessment = false) {
  const cwd = mkdtempSync(join(tmpdir(), "inspect-"));
  folders.push(cwd);
  const args = productionArgs(
    ["--produce", "--goal", "Read a chart", "--replay", ".", "--out", "output"],
    cwd,
  );
  let dir = "";
  await runInWorkspace(
    args,
    () => undefined,
    async (run) => {
      dir = run.dir;
      run.output.write("lesson.sources.json", index);
      if (assessment) {
        run.output.write("lesson.questions.json", [
          {
            id: "r1",
            question: "How many outcomes?",
            type: "retrieval",
            answer: "An accidentally added key",
          },
        ]);
        run.output.write("lesson.solutions.json", [
          { id: "r1", answer: "Six.", feedback: "Each face counts once.", sourceIds: [fact.id] },
        ]);
        run.output.write("03-atoms.json", {
          topics: [
            {
              name: "Counting",
              atoms: [
                { id: fact.atom, refinement: { parent: "Six outcomes and two evens." } },
                { id: "unreviewed", status: "dropped" },
              ],
            },
          ],
        });
      }
      run.output.write("03-evidence.json", {
        atoms: [
          { id: "a-123", admitted: true },
          { id: "a-456", admitted: false },
        ],
      });
      run.output.writeText("scripts/line.txt", "Six outcomes.");
      return { stage: "storyboard", status: "stopped" };
    },
  );
  const query = (...flags: string[]) => inspectProduction(["--inspect", args.out, ...flags], cwd);
  return { dir, query, cwd, args };
}
it("selects a displayed frame, including the exact first and last frame at a transition", async () => {
  const { query } = await sample();
  for (const [seconds, frame, phase] of [
    ["0", 0, "instruction"],
    ["0.999", 23, "instruction"],
    ["1", 24, "question"],
    ["1.51", 36, "question"],
    ["1.55", 37, "answer"],
    ["1.999", 47, "answer"],
  ] as const) {
    expect(await query("--at", seconds)).toMatchObject({
      frame,
      phase,
      facts: [fact],
      part: { id: "hi" },
    });
  }
  expect(await query("--frame", "37", "--verify")).toMatchObject({
    phase: "answer",
    verified: { files: 4 },
  });
});
it("finds the reverse citation set or an excluded review from a specific attempt", async () => {
  const { dir, query, cwd } = await sample();
  for (const id of [fact.id, fact.atom])
    expect(await query("--atom", id)).toMatchObject({
      fact,
      review: { admitted: true },
      shots: index.shots,
    });
  expect(await inspectProduction(["--inspect", dir, "--atom", "a-456"], cwd)).toMatchObject({
    review: { admitted: false },
    shots: [],
  });
});
it("rejects unknown identifiers, impossible times and ambiguous queries", async () => {
  const { query } = await sample();
  for (const flags of [
    ["--at", "2"],
    ["--at", "NaN"],
    ["--frame", "48"],
    ["--frame", "-1"],
    ["--frame", "0.5"],
    ["--frame", "1", "--atom", fact.id],
    ["--atom", "absent"],
  ])
    await expect(query(...flags)).rejects.toThrow();
});
it.each(["changed", "missing", "extra", "checksum"] as const)(
  "spots a %s output before returning a verified result",
  async (kind) => {
    const { dir, query } = await sample();
    const file = join(dir, "scripts/line.txt");
    if (kind === "changed") writeFileSync(file, "Different text.");
    if (kind === "missing") unlinkSync(file);
    if (kind === "extra") writeFileSync(join(dir, "new.mov"), "extra");
    if (kind === "checksum")
      writeJsonAtomic(join(dir, "checksums.json"), { format: "artifact-sha256-v1", files: {} });
    await expect(query("--verify")).rejects.toThrow(/integrity/);
  },
);
it("rejects a workspace pointer to a path outside its runs folder", async () => {
  const { args, query } = await sample();
  writeJsonAtomic(join(args.out, "production.json"), {
    format: "production-run-v1",
    directory: "../other",
    stage: "video",
    mode: "replay",
    status: "ready",
  });
  await expect(query()).rejects.toThrow();
});
it("lets students take the quiz without loading or exposing the answer key", async () => {
  const { query, dir } = await sample(true);
  const result = await query("--quiz", "--verify");
  expect(result).toMatchObject({
    questions: [{ id: "r1", type: "retrieval", question: "How many outcomes?" }],
  });
  expect(JSON.stringify(result)).not.toMatch(/key|Six|face/u);
  unlinkSync(join(dir, "lesson.solutions.json"));
  expect(await query("--quiz")).toMatchObject({ questions: [{ id: "r1" }] });
});
it("traces a question to the film, split and verified claims in both directions", async () => {
  const { query } = await sample(true);
  expect(await query("--question", "r1", "--verify")).toMatchObject({
    solution: { answer: "Six.", feedback: "Each face counts once." },
    facts: [fact],
  });
  expect(await query("--frame", "18")).toMatchObject({ questions: ["r1"] });
  expect(await query("--atom", fact.id)).toMatchObject({
    questions: ["r1"],
    extracted: { topic: "Counting", refinement: { parent: "Six outcomes and two evens." } },
  });
  expect(await query("--atom", "unreviewed")).toMatchObject({
    extracted: { status: "dropped" },
    shots: [],
  });
  await expect(query("--question", "missing")).rejects.toThrow(/no such question/);
  await expect(query("--question", "r1", "--quiz")).rejects.toThrow(/Use one/);
  await expect(query("--frame", "0", "--quiz")).rejects.toThrow(/Use one/);
});
const timed = {
  ...shot,
  start: 0,
  end: 1,
  speechEnd: 1,
  topic: "Travel",
  scene: {
    kind: "journey",
    readout: "totals",
    title: "Journey",
    timeUnit: "s",
    distanceUnit: "m",
    timeLabel: "Time",
    positionLabel: "Position",
    distanceLabel: "Distance",
    displacementLabel: "Displacement",
    stops: [
      { at: 0, position: 0 },
      { at: 4, position: 12 },
      { at: 8, position: 0 },
    ],
  },
};
it("renders a single indexed frame and computes its exact state without an encoder", async () => {
  const { dir, query, cwd } = await sample();
  writeJsonAtomic(join(dir, "lesson.sources.json"), { ...index, shots: [timed] });
  const path = join(cwd, "frame.png");
  const frame = await query("--frame", "6", "--still", "frame.png");
  const bytes = readFileSync(path);
  expect(await sharp(bytes).metadata()).toMatchObject({ width: 1280, height: 720 });
  expect(frame).toMatchObject({
    progress: 0.25,
    point: {
      position: expect.closeTo(6.3),
      distance: expect.closeTo(6.3),
      at: expect.closeTo(2.1),
      timeUnit: "s",
    },
    still: { file: path, sha256: createHash("sha256").update(bytes).digest("hex") },
  });
  expect(await query("--at", "0.999")).toMatchObject({
    point: { displacement: 0, distance: 24, at: 8 },
  });
  await expect(query("--at", "0", "--still", path)).rejects.toThrow(/EEXIST/u);
  expect(readFileSync(path)).toEqual(bytes);
});
it.each([
  { kind: "retrieval", question: "Which one?", answer: "First choice" },
  { kind: "simple", text: "Which one?", answer: "First choice" },
])("exports no answer text in a $kind still during the retrieval pause", async (scene) => {
  const { dir, query, cwd } = await sample();
  writeJsonAtomic(join(dir, "lesson.sources.json"), {
    ...index,
    shots: [{ ...timed, reveal: 0.5, scene }],
  });
  await query("--frame", "11", "--still", "before.svg");
  await query("--frame", "12", "--still", "after.svg");
  expect(readFileSync(join(cwd, "before.svg"), "utf8")).not.toContain("First choice");
  expect(readFileSync(join(cwd, "after.svg"), "utf8")).toContain("First choice");
});

it("protects verified files and rejects incomplete frame export requests", async () => {
  const { dir, query, cwd } = await sample();
  await expect(query("--frame", "2", "--still", "old.svg")).rejects.toThrow(/renderable/);
  await expect(query("--frame", "2", "--still", "out.pdf")).rejects.toThrow(/--still/);
  await expect(query("--quiz", "--still", "out.png")).rejects.toThrow(/--still/);
  writeJsonAtomic(join(dir, "lesson.sources.json"), { ...index, shots: [timed] });
  symlinkSync(dir, join(cwd, "run-link"), "dir");
  await expect(query("--at", "0", "--still", "run-link/art.svg")).rejects.toThrow(
    /outside this run/,
  );
  await expect(query("--at", "0", "--still", join(dir, "scripts/art.png"))).rejects.toThrow(
    /outside this run/,
  );
});
it("traces simulated publisher losses from admitted claims to film frames and practice items", async () => {
  const { dir, query } = await sample(true);
  const source = (domain: string) => ({
    ...cite(domain, `Six outcomes in the example at ${domain}.`, "library").citation,
    relation: "supports",
    reason: "Confirms the count.",
  });
  const atom = {
    id: fact.atom,
    kind: "definition",
    statement: fact.statement,
    status: "corroborated",
    checkedBy: "stand-in",
    admitted: true,
    primary: source("first.org"),
    evidence: [source("second.org"), source("third.edu")],
  };
  writeJsonAtomic(join(dir, "03-evidence.json"), {
    format: "atom-evidence-v1",
    summary: { minPublishers: 2 },
    atoms: [atom, { ...atom, admitted: false, id: "dropped" }],
  });
  expect(await query("--publishers")).toMatchObject({
    admitted: 1,
    supported: 1,
    survivesAnySingleLoss: 1,
  });
  expect(await query("--without-publisher", "first.org")).toMatchObject({
    supported: 1,
    atoms: [{ action: "replace-primary" }],
    affected: { questions: ["r1"] },
  });
  const impact = await query(
    "--without-publisher",
    "second.org",
    "--without-publisher",
    "third.edu",
  );
  expect(impact).toMatchObject({
    supported: 0,
    atoms: [{ action: "research" }],
    affected: { facts: [fact.id], shots: [{ firstFrame: 0 }, { lastFrame: 47 }] },
  });
  await expect(query("--without-publisher", "unknown.edu")).rejects.toThrow(/no admitted/);
  await expect(query("--publishers", "--quiz")).rejects.toThrow(/Use one/);
});
