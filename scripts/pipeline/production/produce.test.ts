import { existsSync, readFileSync, renameSync, symlinkSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";
import { expect, it } from "vitest";
import { z } from "zod";
import { loadCourse } from "../../../src/pipeline/course/load-course.ts";
import {
  readJsonFile,
  writeFileAtomic,
  writeJsonAtomic,
} from "../../../src/pipeline/run/json-file.ts";
import { asScriptCells } from "../../../src/pipeline/run/scripts/script-cell.ts";
import { loadNarrations } from "../../../src/pipeline/video/motion/narration.ts";
import {
  course,
  request,
  answer as respond,
  flags as sessionFlags,
  simulate,
  workspace,
} from "./exchange.test-support.ts";
import { inspectProduction, locateProduction } from "./inspect.ts";
import { runProduction } from "./produce.ts";

async function lessonInputs(shortClips = false) {
  const { dir, root } = await simulate(false, undefined, shortClips);
  const scriptsDir = join(dir, "scripts");
  const audioDir = join(root, "takes");
  const path = join(dir, "cells.json");
  const cells = asScriptCells(readJsonFile(path), path);
  for (const { stem } of cells) {
    const tokens = readFileSync(join(scriptsDir, `${stem}.txt`), "utf8")
      .trim()
      .split(/\s+/u);
    writeFileAtomic(join(audioDir, `${stem}.mp3`), "fixture");
    writeJsonAtomic(join(audioDir, `${stem}.words.json`), {
      id: stem,
      duration: tokens.length * 0.4,
      words: tokens.map((w, i) => ({ w, s: i * 0.4, e: i * 0.4 + 0.35 })),
    });
  }
  const course = loadCourse(join(dir, "course.json"));
  const takes = loadNarrations({ course, cells, audioDir, scriptsDir });
  const scene = {
    kind: "academic",
    board: [{ image: "track.png", heading: "What does the path measure?" }],
    answer: [{ image: "track.png", heading: "Total distance traveled" }],
  };
  const board = {
    format: "motion-storyboard-v1",
    parts: takes.map(({ cell, fingerprint }) => ({
      id: cell.id,
      fingerprint,
      shots: [{ word: 1, atoms: [1], reveal: 12, scene }],
    })),
  };
  writeJsonAtomic(join(root, "pack/board.json"), board);
  await sharp({ create: { width: 1280, height: 720, channels: 3, background: "skyblue" } })
    .png()
    .toFile(join(root, "pack/track.png"));
  return { root, board };
}

const proof = z.object({ frame: z.number(), name: z.string() });

it.each(["--course", "--from"])(
  "replays generated diagrams with the session identities and timing from %s",
  async (input) => {
    const { root } = await lessonInputs();
    const create = [
      "--produce",
      "--session",
      input,
      input === "--from" ? "out" : course,
      "--takes",
      "takes",
      "--style",
      "academic",
      "--stop-after",
      "storyboard",
      "--out",
      "diagram",
    ];
    const script = (line: string) => {
      if (!line.startsWith("session: ")) return;
      const path = line.slice("session: ".length);
      const item = request.parse(readJsonFile(path));
      if (item.label !== "direct motion" && item.label !== "check motion") {
        respond(path, false);
        return;
      }
      const board = { title: "Distance", left: { label: "Path", terms: ["Total length"] } };
      const scene = {
        kind: "diagram",
        board,
        change: { kind: "underline", word: 2, side: "left", item: 1 },
      };
      const result =
        item.label === "check motion"
          ? { reviews: [{ shot: 1, result: "approve", note: "The diagram shows the path." }] }
          : { shots: [{ word: 1, atoms: [1], scene }] };
      writeJsonAtomic(join(dirname(path), item.responseFile), {
        author: item.agent,
        requestSha256: item.requestSha256,
        result,
      });
    };
    expect(await runProduction(create, root, script)).toBe(0);
    const original = locateProduction(join(root, "diagram")).dir;
    const replay = ["--produce", "--replay", "diagram", "--out", "rebuilt"];
    expect(
      await runProduction(replay, root, (line) => {
        if (line.startsWith("session: ")) throw new Error("unexpected generation");
      }),
    ).toBe(0);
    const copy = locateProduction(join(root, "rebuilt")).dir;
    expect(readJsonFile(join(copy, "08-motion.json"))).toMatchObject({ kinds: ["diagram"] });
    for (const file of [
      "08-storyboard.json",
      "08-reviews.json",
      "cells.json",
      "proofs/proofs.json",
    ]) {
      expect(readJsonFile(join(copy, file))).toEqual(readJsonFile(join(original, file)));
    }
  },
);

it.each([
  ["--replay", ["--replay", "out"]],
  ["--from", ["--from", "out", "--session"]],
] as const)(
  "rebuilds a sealed academic lesson made with %s using only its own files",
  async (_, source) => {
    const { root, board } = await lessonInputs();
    const produce = async (out: string, flags: readonly string[]) => {
      const code = await runProduction(["--produce", "--out", out, ...flags], root, (line) => {
        if (line.startsWith("session: ")) throw new Error(`Unexpected request: ${line}`);
      });
      expect(code).toBe(0);
      return locateProduction(join(root, out)).dir;
    };
    const first = await produce("lesson", [
      ...source,
      "--takes",
      "takes",
      "--academic",
      "pack",
      "--stop-after",
      "storyboard",
    ]);
    expect(readJsonFile(join(first, "08-reviews.json"))).toEqual([]);
    expect(readJsonFile(join(first, "clips.json"))).toMatchObject({
      topics: [
        { kind: "topic", src: expect.stringMatching(/^lesson\.mp4#t=0,/) },
        { kind: "topic", src: expect.stringContaining("#t=") },
      ],
      introductions: [{ kind: "recap", src: expect.stringContaining("#t=") }],
    });
    expect(readJsonFile(join(first, "08-motion.json"))).toMatchObject({
      kinds: ["academic"],
      addedSilence: expect.closeTo(3 * (3 - 0.05)),
    });
    expect(readFileSync(join(first, "artwork/board.json"), "utf8")).toBe(
      readFileSync(join(root, "pack/board.json"), "utf8"),
    );
    const pixels = (folder: string) => sharp(join(folder, "track.png")).raw().toBuffer();
    const original = await pixels(join(root, "pack"));
    expect((await pixels(join(first, "artwork"))).equals(original)).toBe(true);
    for (const folder of ["out", "takes", "pack"])
      renameSync(join(root, folder), join(root, `moved-${folder}`));
    const rebuilt = await produce("copy", ["--replay", "lesson"]);
    expect(readJsonFile(join(rebuilt, "08-storyboard.json"))).toEqual(board);
    expect(readJsonFile(join(rebuilt, "lesson.sources.json"))).toEqual(
      readJsonFile(join(first, "lesson.sources.json")),
    );
    const [question, answer] = z
      .array(proof)
      .parse(readJsonFile(join(rebuilt, "proofs/proofs.json")));
    if (!question || !answer) throw new Error("Expected both sides of a retrieval");
    const still = (frame: number, file: string) =>
      inspectProduction(
        ["--inspect", "copy", "--verify", "--frame", String(frame), "--still", file],
        root,
      );
    expect(await still(question.frame, "before.svg")).toMatchObject({ phase: "question" });
    const svg = readFileSync(join(root, "before.svg"), "utf8");
    expect(svg).toContain("data:image/");
    expect(svg).not.toContain("traveled");
    await still(answer.frame, "after.svg");
    expect(readFileSync(join(root, "after.svg"), "utf8")).toContain("traveled");
    expect(await still(answer.frame, "after.png")).toMatchObject({ phase: "answer" });
    const png = readFileSync(join(root, "after.png"));
    expect(await sharp(png).metadata()).toMatchObject({ width: 2560, height: 1440 });
    expect(png.equals(readFileSync(join(rebuilt, "proofs", answer.name)))).toBe(true);
  },
);

it("replaces a board in a new attempt and rejects artwork linked outside that run", async () => {
  const { root, board } = await lessonInputs();
  const local = ["--academic", "pack"];
  const make = [...sessionFlags, ...local, "--takes", "takes", "--stop-after", "storyboard"];
  expect(
    await runProduction(make, root, (line) => {
      if (line.startsWith("session: ")) respond(line.slice("session: ".length), false);
    }),
  ).toBe(0);
  const latest = () => locateProduction(join(root, "out")).dir;
  const original = latest();
  const panel = board.parts[0]?.shots[0]?.scene.board[0];
  if (!panel) throw new Error("Missing test panel");
  panel.heading = "A new heading";
  writeJsonAtomic(join(root, "pack/board.json"), board);
  const replay = ["--produce", "--replay", "out", ...local, "--out"];
  expect(await runProduction([...replay, "out"], root, () => undefined)).toBe(0);
  const replacement = latest();
  expect(replacement).not.toBe(original);
  expect(readJsonFile(join(replacement, "08-storyboard.json"))).toEqual(board);
  expect(await inspectProduction(["--inspect", original, "--verify"], root)).toMatchObject({
    stage: "storyboard",
  });
  const artwork = join(replacement, "artwork");
  renameSync(artwork, join(root, "outside"));
  symlinkSync(join(root, "outside"), artwork, "dir");
  await expect(
    inspectProduction(["--inspect", "out", "--frame", "0", "--still", "linked.svg"], root),
  ).rejects.toThrow();
  expect(existsSync(join(root, "linked.svg"))).toBe(false);
  await expect(runProduction([...replay, "changed"], root, () => undefined)).rejects.toThrow(
    /integrity/,
  );
  expect(existsSync(join(root, "changed"))).toBe(false);
});

it("does not bundle external files linked from an explicit recordings folder", async () => {
  const root = workspace();
  const source = join(root, "external.json");
  writeJsonAtomic(source, { answers: {} });
  writeJsonAtomic(join(root, "recordings/recording.json"), {});
  symlinkSync(source, join(root, "recordings/model.recording.json"));
  const args = [
    "--produce",
    "--course",
    course,
    "--replay",
    "recordings",
    "--academic",
    "pack",
    "--out",
    "out",
  ];
  await expect(runProduction(args, root, () => undefined)).rejects.toThrow(/local file/);
  const { dir } = locateProduction(join(root, "out"));
  expect(existsSync(join(dir, "recordings/model.recording.json"))).toBe(false);
});

it("resumes and replays separate lessons with clip-local captions and review links", async () => {
  const { root } = await lessonInputs(true);
  const run = async (name: string, flags: string[]) => {
    const result = await runProduction(["--produce", "--out", name, ...flags], root, (line) => {
      if (line.startsWith("session: ")) throw new Error(`Unexpected generation: ${line}`);
    });
    expect(result).toBe(0);
    return locateProduction(join(root, name)).dir;
  };
  const dir = await run("split", [
    "--from",
    "out",
    "--takes",
    "takes",
    "--session",
    "--academic",
    "pack",
    "--stop-after",
    "storyboard",
  ]);
  const clips = readJsonFile(join(dir, "clips.json"));
  expect(clips).toMatchObject({
    topics: [{ src: "clip-01.mp4" }, { src: "clip-02.mp4" }],
    introductions: [{ src: "clip-03.mp4" }],
  });
  const copy = await run("rebuilt", ["--replay", "split"]);
  expect(readJsonFile(join(copy, "clips.json"))).toEqual(clips);
  expect(readJsonFile(join(copy, "lesson.sources.json"))).toMatchObject({
    parts: [
      { media: { offset: 0 } },
      { media: { src: "clip-02.mp4" } },
      { media: { src: "clip-03.mp4" } },
    ],
  });
  expect(readJsonFile(join(copy, "writing/inputs.json"))).toMatchObject({ shortClips: true });
});
