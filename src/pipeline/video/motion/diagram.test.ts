import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { scriptedDeps } from "../../atoms/fixtures/scripted.ts";
import { directMotion } from "./director.ts";
import { take } from "./fixtures.test-support.ts";
import { rasterize } from "./frames.ts";
import { renderProofs } from "./render.ts";
import { renderScene } from "./scene.ts";
import { diagramScene } from "./scene-schema.ts";
import { compileStoryboard } from "./storyboard.ts";
import { frameAt } from "./timeline.ts";

const left = { label: "Counted", symbol: "list", terms: ["Hits", "Misses"] };
const right = { label: "Total", symbol: "group", terms: ["All positives"] };
const first = { title: "Recall", left, right, link: "flow" };
const change = { kind: "showRight", word: 4 };
const scene = { kind: "diagram", board: first, change };
const sheet = { shots: [{ word: 1, atoms: [1], scene }] };

function planFor(input: unknown) {
  const n = take();
  return compileStoryboard([n], {
    format: "motion-storyboard-v1",
    parts: [
      {
        id: n.cell.id,
        fingerprint: n.fingerprint,
        shots: [{ word: 1, atoms: [1], scene: input }],
      },
    ],
  });
}

function sample(input: unknown, seconds: number) {
  const { clips, narrationStarts } = planFor(input).timeline;
  const { clip, progress, context } = frameAt(clips, (narrationStarts[0] ?? 0) + seconds);
  return renderScene(clip.scene, progress, context);
}

describe("academic diagrams", () => {
  it("uses word onsets for the second panel, without an external image or leaked answer", async () => {
    const before = sample(scene, 1.49);
    expect(before).toContain("Misses");
    expect(before).not.toContain("All positives");
    const after = sample(scene, 2.2);
    expect(after).toContain("All positives");
    expect(after).not.toContain("<image");
    expect((await rasterize(after, 2)).length).toBe(2560 * 1440 * 3);
  });
  it("shows one word disappearing and keeps neighboring words still until the cue", () => {
    const example = {
      ...scene,
      board: {
        title: "Parts of a word",
        left: { label: "Word", terms: ["sun", "light"], joined: true },
      },
      change: { kind: "remove", word: 4, side: "left", item: 1 },
    };
    expect(sample(example, 1.4)).toContain(">sun<");
    expect(sample(example, 1.8)).toContain(">sun<");
    expect(sample(example, 2.4)).not.toContain(">sun<");
    expect(sample(example, 2.4)).toContain(">light<");
  });
  it("rejects missing subjects, impossible actions and overflowing words", () => {
    const board = { title: "Item", left };
    for (const invalid of [
      { ...scene, board },
      { ...scene, board: { ...first, link: undefined } },
      { ...scene, change: { kind: "highlight", side: "right", word: 2, item: 2 } },
      { ...scene, change: { kind: "remove", side: "right", word: 2, item: 1 } },
      { ...scene, answer: first },
      {
        ...scene,
        board: {
          ...first,
          left: { ...left, terms: ["MMMMMMMMMMMMMMMMMMMM", "MMMMMMMMMMMMMMMMMMMM"] },
        },
      },
    ])
      expect(diagramScene.safeParse(invalid).success).toBe(false);
    expect(() => planFor({ ...scene, change: { ...change, word: 10 } })).toThrow();
    expect(() => planFor({ ...scene, change: { ...change, word: 7 } })).toThrow(/second remaining/);
    expect(() => planFor({ kind: "diagram", board, answer: first })).toThrow(/matching retrieval/);
  });
  it("delivers distinct proofs before the cue and once the change settles", async () => {
    const plan = planFor({ ...scene, change: { ...change, word: 6 } });
    const dir = mkdtempSync(join(tmpdir(), "diagram-"));
    try {
      const frames = await renderProofs(plan, dir);
      const changeAt = plan.timeline.clips[0]?.changeAt ?? -1;
      expect(frames).toHaveLength(2);
      const [a, b] = frames;
      if (!a || !b) throw new Error("Missing before or after proof");
      expect(a.time).toBeLessThan(changeAt);
      expect(b.time).toBeGreaterThan(changeAt + 0.32);
      expect(readFileSync(join(dir, a.name))).not.toEqual(readFileSync(join(dir, b.name)));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("keeps the answer out of sample frames until the required reveal", () => {
    const n = { ...take(), practice: { cue: 3, reveal: 5 } };
    const quiz = { kind: "diagram", board: { title: "Which set?", left }, answer: first };
    const plan = compileStoryboard(
      [n],
      {
        format: "motion-storyboard-v1",
        parts: [
          {
            id: n.cell.id,
            fingerprint: n.fingerprint,
            shots: [{ word: 1, atoms: [1], scene: quiz, reveal: 5 }],
          },
        ],
      },
      2,
    );
    const reveal = plan.timeline.clips[0]?.reveal ?? 0;
    const at = (time: number) => {
      const { clip, progress, context } = frameAt(plan.timeline.clips, time);
      return renderScene(clip.scene, progress, context);
    };
    expect(reveal).toBeGreaterThan(3);
    expect(at(reveal - 0.01)).not.toContain("All positives");
    expect(at(reveal)).toContain("All positives");
  });
  it("uses the same independent repair cycle as other motion styles", async () => {
    let review = 0;
    const { asked, deps } = scriptedDeps((req) => ({
      record:
        req.agent === "scriptWriter"
          ? sheet
          : {
              reviews: [
                { shot: 1, result: review++ ? "approve" : "repair", note: "Check the display." },
              ],
            },
    }));
    const out = await directMotion([take()], deps, 1, "academic");
    expect(asked.map((r) => r.label)).toEqual([
      "direct motion",
      "check motion",
      "revise motion",
      "check motion",
    ]);
    expect(out.reviews[0]?.attempts).toHaveLength(2);
    expect(compileStoryboard([take()], out.board).report.kinds).toEqual(["diagram"]);
  });
});
