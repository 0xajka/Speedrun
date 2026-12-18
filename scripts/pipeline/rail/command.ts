import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { runFfmpeg, runProcess } from "../../../src/pipeline/audio/process.ts";
import { makeVideo } from "../../../src/pipeline/video/make-video.ts";
import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import { railInput } from "./inputs.ts";
import { type RailMode, renderRail } from "./renderer.ts";

function settings(argv: readonly string[], cwd: string) {
  const { values: v } = parseArgs({
    args: [...argv],
    options: {
      motion: { type: "string" },
      from: { type: "string" },
      out: { type: "string" },
      frame: { type: "string" },
      "check-motion": { type: "boolean" },
    },
  });
  if (v.motion !== "rail" || !v.from?.trim())
    throw new Error("Use --motion rail --from <narrated run>");
  const root = realpathSync(resolve(cwd, v.from));
  if (v["check-motion"]) {
    if (v.out !== undefined || v.frame !== undefined)
      throw new Error("Use --check-motion without --out or --frame");
    return { root, mode: { type: "check" } } as const;
  }
  const suffix = v.frame === undefined ? ".mp4" : ".png";
  if (!v.out?.endsWith(suffix)) throw new Error(`Supply --out <path${suffix}>`);
  if (v.frame !== undefined && !/^\d+$/u.test(v.frame))
    throw new Error("Use a nonnegative frame index");
  const out = resolve(cwd, v.out);
  const mode: RailMode =
    v.frame === undefined ? { type: "film", out } : { type: "frame", index: Number(v.frame), out };
  return { root, mode };
}

async function font(pattern: string) {
  return (await runProcess("fc-match", ["-f", "%{file}", pattern])).toString();
}

export async function railNarration(dir: string, takes: readonly Narration[], out: string) {
  await makeVideo({
    cells: takes.map((t) => t.cell),
    audioDir: join(dir, "audio"),
    scriptsDir: join(dir, "scripts"),
    outPath: out,
    title: "Distance and displacement",
    style: {
      font: await font("Nimbus Sans"),
      boldFont: await font("Nimbus Sans:style=Bold"),
      label: "Motion along a line",
    },
    concurrency: 3,
    ffmpeg: runFfmpeg,
  });
  return out;
}

function checkDestination(path: string, dir: string) {
  const source = realpathSync(dir);
  const parent = dirname(path);
  let ancestor = parent;
  while (!existsSync(ancestor)) ancestor = dirname(ancestor);
  const rel = relative(source, resolve(realpathSync(ancestor), relative(ancestor, parent)));
  if (rel !== ".." && !rel.startsWith(`..${sep}`))
    throw new Error("Write rail outputs outside the original run directory");
  mkdirSync(parent, { recursive: true });
}

export async function railCommand(argv: readonly string[], cwd: string) {
  const { root, mode } = settings(argv, cwd);
  const { takes, dir, original } = await railInput(root);
  if (mode.type !== "check") checkDestination(mode.out, dir);
  const temp = mkdtempSync(join(tmpdir(), "rail-source-"));
  try {
    return await renderRail(
      takes,
      mode,
      async () => original ?? railNarration(dir, takes, join(temp, "voice.mp4")),
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
