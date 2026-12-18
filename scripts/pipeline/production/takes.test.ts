import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { take } from "../../../src/pipeline/video/motion/fixtures.test-support.ts";
import { indexTakes, restoreTakes } from "./takes.ts";

const dirs: string[] = [];
function example() {
  const base = mkdtempSync(join(tmpdir(), "takes-"));
  dirs.push(base);
  const source = join(base, "studio");
  const target = join(base, "render");
  const replay = join(base, "recording");
  const archive = join(replay, "audio");
  const n = take();
  const timing = `${n.cell.stem}.words.json`;
  const mp3 = `${n.cell.stem}.mp3`;
  mkdirSync(source);
  writeFileSync(join(source, timing), JSON.stringify(n.words));
  writeFileSync(join(source, mp3), Buffer.from([4, 9, 11]));
  return { source, target, replay, archive, n, timing, mp3 };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it("selects only the screened cells and reproduces audio, timing and script hashes", async () => {
  const { source, target, replay, archive, n, mp3 } = example();
  writeFileSync(join(source, "other.mp3"), "unrelated");
  expect(restoreTakes([n.cell], target, null, replay)).toBeNull();
  const recorded = await indexTakes([n], source, null, archive);
  const from = restoreTakes([n.cell], target, null, replay);
  expect(from).toBe(archive);
  expect(await indexTakes([n], target, from, null)).toEqual(recorded);
  expect(readFileSync(join(target, mp3))).toEqual(Buffer.from([4, 9, 11]));
  expect(() => readFileSync(join(target, "other.mp3"))).toThrow();
});
it.each(["mp3", "timing", "script"] as const)(
  "detects altered %s data in a saved take",
  async (which) => {
    const e = example();
    const { source, target, replay, archive, n } = e;
    await indexTakes([n], source, null, archive);
    if (which !== "script") writeFileSync(join(archive, e[which]), "changed");
    const from = restoreTakes([n.cell], target, null, replay);
    const actual = which === "script" ? { ...n, script: "A different question?" } : n;
    await expect(indexTakes([actual], target, from, null)).rejects.toThrow(/manifest/);
  },
);
it("requires a manifest for recorded takes and rejects symlinks", () => {
  const { source, target, replay, archive, n, mp3 } = example();
  mkdirSync(archive, { recursive: true });
  expect(() => restoreTakes([n.cell], target, null, replay)).toThrow(/manifest/);
  symlinkSync(join(source, mp3), join(archive, mp3));
  writeFileSync(join(archive, `${n.cell.stem}.words.json`), "[]");
  expect(() => restoreTakes([n.cell], target, archive, null)).toThrow(/audio/);
});
