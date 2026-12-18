import { expect, it } from "vitest";
import { webVtt } from "./captions.ts";
import { cell, take } from "./fixtures.test-support.ts";
import { rasterize } from "./frames.ts";
import { renderScene } from "./scene.ts";
import { simpleStoryboard } from "./simple.ts";
import { compileStoryboard, motionBrief } from "./storyboard.ts";
import { bindNarration, frameAt } from "./timeline.ts";

function example(script: string, statements: string[]) {
  const words = script.split(/\s+/u).map((w, i) => ({ w, s: i * 0.5, e: i * 0.5 + 0.4 }));
  const facts = statements.map((statement, i) => ({ id: `fact-${i}`, statement }));
  return bindNarration(cell, script, facts, { words, duration: words.length * 0.5 });
}

it("holds a single named example while the full explanation remains in the captions", async () => {
  const line =
    "A spam filter scans incoming messages to decide which messages belong in the inbox.";
  const n = example(line, [
    "Only send trusted messages.",
    "A spam filter scans incoming messages.",
  ]);
  const topics = new Map([[cell.id, { example: { label: "a spam filter", why: line } }]]);
  const plan = compileStoryboard([n], simpleStoryboard([n], topics));
  expect(plan.report.uncited).toEqual(["fact-0"]);
  expect(plan.timeline.clips).toMatchObject([
    { scene: { kind: "simple", text: "A spam filter" }, sources: ["fact-1"] },
  ]);
  const svg = (time: number) => {
    const { clip, progress, context } = frameAt(plan.timeline.clips, time);
    return renderScene(clip.scene, progress, context);
  };
  expect(svg(0)).not.toBe(svg(2));
  expect(svg(2)).toBe(svg(plan.timeline.duration - 0.1));
  expect(svg(2)).not.toContain("inbox");
  expect(webVtt([n], plan.timeline)).toContain("inbox.");
  await expect(rasterize(svg(2))).resolves.toBeInstanceOf(Buffer);
});

it("reveals only the spoken answer after the full practice pause", () => {
  const n = { ...take(), practice: { cue: 4, reveal: 6 } };
  const plan = compileStoryboard([n], simpleStoryboard([n], new Map()), 3);
  const quiz = plan.timeline.clips[1];
  expect(quiz?.reveal).toBeCloseTo(6.4);
  const svg = (time: number) => {
    const { clip, progress, context } = frameAt(plan.timeline.clips, time);
    return renderScene(clip.scene, progress, { ...context, topic: "All positives." });
  };
  expect(svg(6.39)).toContain("Which set?");
  expect(svg(6.39)).not.toContain("All positives.");
  expect(svg(6.4)).toContain("All positives.");
  expect(svg(6.4)).not.toContain("Which set?");
  expect(webVtt(plan.narrations, plan.timeline)).toContain("00:00:06.400 -->");
});

it("allows only a topic label when no source matches and rejects fabricated citations", () => {
  const n = example("Think it through.", ["Find the numerator.", "Divide by the denominator."]);
  const board = simpleStoryboard([n], new Map());
  const shot = board.parts[0]?.shots[0];
  if (!shot) throw new Error("Missing shot");
  expect(compileStoryboard([n], board).timeline.clips).toMatchObject([
    { scene: { text: "Recall" }, sources: [] },
  ]);
  shot.scene.text = "An unsupported claim.";
  expect(() => compileStoryboard([n], board)).toThrow(/source/);
  shot.atoms = [999];
  expect(() => compileStoryboard([n], board)).toThrow(/unknown atom/);
});

it("preserves the default director vocabulary and escapes simple text", () => {
  expect(JSON.stringify(motionBrief([take()]).target)).not.toContain('"simple"');
  expect(JSON.stringify(motionBrief([take()], "simple").target)).toContain('"simple"');
  const svg = renderScene({ kind: "simple", text: "x < y & <script>" }, 1, {});
  expect(svg).toContain("&lt;script&gt;");
  expect(svg).not.toContain("<script>");
});

it("uses verified paragraph sources for a recap that restates a fact in fresh words", () => {
  const statement = "Keep a number available for comparison.";
  const restatement = "Could you pick a box that fits the shelf?";
  const n = example(`Recall the shelf width while shopping for a storage box.\n\n${restatement}`, [
    statement,
  ]);
  const source = { role: "definition" as const, id: "fact-0", statement };
  const plan = {
    cell: { kind: "topic" as const, id: cell.id },
    steps: [
      { paragraph: 1, move: "retrieve" as const, sources: [] },
      { paragraph: 2, move: "reconstruct" as const, sources: [source] },
    ],
    checks: [
      {
        kind: "compare",
        cue: { paragraph: 1, position: "last" },
        answer: { paragraph: 2, sourceIds: [source.id] },
        feedback: { paragraph: 3, sourceIds: [source.id] },
      },
    ] as const,
  };
  const board = () => simpleStoryboard([n], new Map(), new Map([[cell.id, plan]]));
  expect(compileStoryboard([n], board()).timeline.clips).toMatchObject([
    { scene: { text: "Recall" }, sources: [] },
    { scene: { text: restatement }, sources: ["fact-0"] },
  ]);
  const misaligned = { ...n, script: n.script.replace("width", "depth") };
  expect(
    simpleStoryboard([misaligned], new Map(), new Map([[cell.id, plan]])).parts[0]?.shots,
  ).toMatchObject([{ atoms: [], scene: { text: "Recall" } }]);
  source.statement = "Unrelated text.";
  expect(board().parts[0]?.shots).toMatchObject([{ atoms: [], scene: { text: "Recall" } }]);
  source.statement = statement;
  plan.cell.id = "wrong";
  expect(board().parts[0]?.shots[0]?.atoms).toEqual([]);
  expect(board().parts[0]?.shots).toHaveLength(1);
});

it("keeps two short instructions visible without revealing the answer early", () => {
  const line = "Count the words. Double your count. Which number? Six words.";
  const n = {
    ...example(line, ["Count the words.", "Double your count.", "Six words."]),
    practice: { cue: 7, reveal: 9, sourceIds: ["fact-2"] },
  };
  const plan = compileStoryboard([n], simpleStoryboard([n], new Map()), 3);
  expect(plan.timeline.clips).toMatchObject([
    { scene: { text: "Count the words. Double your count." }, sources: ["fact-0", "fact-1"] },
    { scene: { text: "Which number?", answer: "Six words." }, sources: ["fact-2"] },
  ]);
});

it("does not restart the same title animation for every unbound sentence", () => {
  const n = example(
    "What do you remember from the last lesson we studied? Try to recall the details one at a time.",
    ["Plants need sunlight."],
  );
  expect(simpleStoryboard([n], new Map()).parts[0]?.shots).toMatchObject([
    { scene: { text: "Recall" }, atoms: [] },
  ]);
});
