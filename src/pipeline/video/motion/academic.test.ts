import { mkdtempDisposableSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it, onTestFinished } from "vitest";
import { loadArtwork, prepareAcademic } from "./academic.ts";
import { academicPainter } from "./academic-render.ts";
import { ffmpegArguments } from "./encode.ts";
import { take } from "./fixtures.test-support.ts";
import { rasterize } from "./frames.ts";
import { renderScene } from "./scene.ts";
import { academicScene } from "./scene-schema.ts";
import { compileStoryboard, motionBrief } from "./storyboard.ts";
import { frameAt } from "./timeline.ts";

const student = { image: "student.png", heading: "Which set?" };
const answer = { image: "answer.png", heading: "All positives" };
const quiz = academicScene.parse({ kind: "academic", board: [student], answer: [answer] });
const narration = { ...take(), practice: { cue: 4, reveal: 6 } };
const source = {
  format: "motion-storyboard-v1",
  parts: [
    {
      id: narration.cell.id,
      fingerprint: narration.fingerprint,
      shots: [{ word: 1, atoms: [1], scene: quiz, reveal: 6 }],
    },
  ],
};
const pixel = (background: string) =>
  sharp({ create: { width: 8, height: 8, channels: 3, background } })
    .png()
    .toBuffer();

it("pins the answer to the audio after thinking time and renders only the active artwork", async () => {
  const folder = mkdtempDisposableSync(join(tmpdir(), "art-"));
  onTestFinished(() => folder.remove());
  const dir = folder.path;
  const target = join(dir, "final");
  writeFileSync(join(dir, "board.json"), JSON.stringify(source));
  writeFileSync(join(dir, "student.png"), await pixel("#c8dff3"));
  writeFileSync(join(dir, "answer.png"), await pixel("#668933"));
  writeFileSync(join(dir, "unused.png"), "not a picture");
  const board = await prepareAcademic([narration], dir, target);
  expect(readdirSync(target).sort()).toEqual(["answer.png", "board.json", "student.png"]);
  const { timeline } = compileStoryboard([narration], board, 3);
  const art = await loadArtwork(target, [quiz]);
  const paint = academicPainter(art);
  const at = (time: number) => {
    const { clip, progress, context } = frameAt(timeline.clips, time);
    return paint(clip.scene, progress, context);
  };
  const reveal = timeline.clips[0]?.reveal ?? 0;
  expect(reveal).toBeCloseTo(6.4);
  const before = at(reveal - 1 / 24);
  expect(before).toContain("Which set?");
  expect(before).not.toContain("All positives");
  expect(before).not.toContain(art.get("answer.png"));
  const after = at(reveal);
  expect(after).toContain("All positives");
  expect(after).not.toContain(art.get("student.png"));
  expect(await rasterize(after, 2)).toHaveLength(2560 * 1440 * 3);
  expect(at(reveal + 1)).toEqual(after);
  expect(at(reveal - 1)).toEqual(before);
});

it("isolates PNG assets, refuses symlinks and stale scripts and keeps the destination untouched", async () => {
  const temp = mkdtempDisposableSync(join(tmpdir(), "boards-"));
  onTestFinished(() => temp.remove());
  const dir = temp.path;
  const out = join(dir, "final");
  writeFileSync(join(dir, "board.json"), JSON.stringify(source));
  writeFileSync(join(dir, "student.png"), "<svg/>");
  const attempt = () => prepareAcademic([narration], dir, out);
  await expect(attempt()).rejects.toThrow(/PNG/);
  writeFileSync(join(dir, "student.png"), await pixel("teal"));
  symlinkSync(join(dir, "student.png"), join(dir, "answer.png"));
  await expect(attempt()).rejects.toThrow();
  await expect(
    prepareAcademic([{ ...narration, fingerprint: "0".repeat(64) }], dir, out),
  ).rejects.toThrow(/changed/);
  expect(readdirSync(dir)).not.toContain("final");
});

it.each([
  "../file.png",
  "x/y.png",
  "x.png#payload",
  "x.PNG",
  "file:/test.png",
  "name.jpg",
  "x.svg",
  "x.png\n",
])("rejects untrusted picture names %j", (image) => {
  expect(academicScene.safeParse({ ...quiz, board: [{ image }] }).success).toBe(false);
});

it("keeps short labels readable and encodes unsupported markup as text", async () => {
  const scene = academicScene.parse({
    ...quiz,
    board: [{ ...student, heading: "A & B < C", mark: { x: 0.5, y: 0.5, text: "7" } }],
  });
  const artwork = new Map([[student.image, (await pixel("blue")).toString("base64")]]);
  expect(() => renderScene(scene, 0, {})).toThrow(/artwork/);
  const svg = renderScene(scene, 0, { artwork });
  expect(svg).toContain("A &amp; B &lt; C");
  expect(svg).toContain(">7</text>");
  expect(academicScene.safeParse({ ...scene, board: [student, answer, student] }).success).toBe(
    false,
  );
  const tiny = { ...student, example: { shape: "plain", items: ["W".repeat(20), "W".repeat(20)] } };
  expect(() =>
    renderScene(academicScene.parse({ ...quiz, board: [tiny] }), 0, { artwork }),
  ).toThrow(/legible/);
});

it("moves only the indicated words and holds stable after the action", async () => {
  const artwork = new Map([[student.image, (await pixel("teal")).toString("base64")]]);
  const scene = (action: string) =>
    academicScene.parse({
      kind: "academic",
      board: [{ ...student, example: { items: ["left", "right"], shape: "thought", action } }],
    });
  const paint = academicPainter(artwork);
  const swap = scene("swap");
  const at = (seconds: number) => paint(swap, 0.25, { seconds });
  const coord = (svg: string, word: string) =>
    Number(svg.match(new RegExp(`<text x="([^"]+)" y="[^"]+">${word}<`))?.[1]);
  const start = at(0);
  expect(coord(start, "left")).toBeLessThan(coord(start, "right"));
  expect(coord(at(0.34), "left")).toBeCloseTo(coord(at(0.34), "right"));
  const final = at(1);
  expect(coord(final, "left")).toBeGreaterThan(coord(final, "right"));
  expect(at(4)).toBe(final);
  expect(paint(scene("reverse"), 0, {})).toBe(final);
  const mask = paint(scene("mask"), 0.5, { seconds: 0.6 });
  expect(mask).not.toContain(">left<");
  expect(mask).toContain(">?</text>");
  expect(mask).toContain(">right<");
  expect(paint(scene("highlight"), 0.5, { seconds: 0.6 })).toContain("<path");
});

it("uses the academic brief and QHD speech mix only for illustrated output", () => {
  const files = { audio: "audio", metadata: "meta", captions: "track", output: "film" };
  expect(motionBrief([narration], "academic").constraints.join(" ")).toContain("PNG");
  const flags = ffmpegArguments({ ...files, academic: true });
  expect(flags).toContain("2560x1440");
  expect(flags[flags.indexOf("-af") + 1]).toContain("loudnorm=I=-16:LRA=9:TP=-2.5");
  expect(flags[flags.indexOf("-b:a") + 1]).toBe("192k");
  expect(ffmpegArguments(files)).toContain("1280x720");
  expect(ffmpegArguments(files)).not.toContain("-af");
  expect(ffmpegArguments(files)).toContain("128k");
});
