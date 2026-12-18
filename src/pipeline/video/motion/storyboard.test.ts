import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { board, take } from "./fixtures.test-support.ts";
import { FPS } from "./frames.ts";
import { renderMotion, renderProofs } from "./render.ts";
import { compileStoryboard, motionBrief } from "./storyboard.ts";

it("exports the record schema and local 1-based references without assuming frame timing", () => {
  const brief = motionBrief([take()]);
  expect(brief.parts[0]?.words[5]).toEqual({ word: 6, text: "All", seconds: 2.5 });
  expect(brief.parts[0]?.facts[0]).toMatchObject({ number: 1, id: "first#1" });
  expect(brief.target).toMatchObject({ type: "object", additionalProperties: false });
  expect(compileStoryboard([take()], board()).report).toMatchObject({
    shots: 2,
    questions: 1,
    facts: 1,
    cited: 1,
    uncited: [],
  });
});
it("blocks shots or answer reveals that would be invisible between consecutive frames", () => {
  expect(() => compileStoryboard([take("first", 0.005)], board())).toThrow(/no visible/);
});
it("creates before and after proofs of the quiz without launching an encoder or decoding audio", async () => {
  const dir = mkdtempSync(join(tmpdir(), "storyboard-"));
  try {
    const plan = compileStoryboard([take()], board());
    const proofs = await renderProofs(plan, dir);
    expect(proofs).toHaveLength(3);
    expect(proofs[1]?.time).toBeLessThan(3.5);
    expect(proofs[2]?.time).toBeGreaterThan(3.5);
    for (const p of proofs) {
      expect(Number.isInteger(p.frame)).toBe(true);
      expect(p.time).toBe(p.frame / FPS);
      const info = await sharp(join(dir, p.name)).metadata();
      expect(info).toMatchObject({ width: 1280, height: 720, format: "png" });
      expect(p.sources).toEqual(["first#1"]);
    }
    expect(JSON.parse(readFileSync(join(dir, "proofs.json"), "utf8"))).toEqual(proofs);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
it("rejects ambiguous destinations and out-of-range worker counts before rendering", async () => {
  const plan = compileStoryboard([take()], board());
  const args = { audioDir: "", outPath: "foo.wav", title: "First", concurrency: 4 };
  await expect(renderMotion(plan, args)).rejects.toThrow(/mp4/);
  await expect(
    renderMotion(plan, { ...args, outPath: "foo.mp4", concurrency: 16 }),
  ).rejects.toThrow(/concurrency/);
});
