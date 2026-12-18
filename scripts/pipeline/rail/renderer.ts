import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { runFfmpeg, runProcess } from "../../../src/pipeline/audio/process.ts";
import { writeFileAtomic, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { fileDigest } from "../../../src/pipeline/video/motion/render.ts";
import type { Narration } from "../../../src/pipeline/video/motion/timeline.ts";
import { encodeRail } from "./encode.ts";
import { railCaptions, railTimeline } from "./timeline.ts";

const film = fileURLToPath(new URL("../../../motion/rail/film.py", import.meta.url));
const diagnostics = z.object({
  width: z.literal(1920),
  height: z.literal(1080),
  fps: z.literal(30),
  frames: z.int().positive(),
  duration: z.number().positive(),
  motion: z.looseObject({
    frames: z.record(
      z.enum(["intro", "example", "return", "inspector", "roundTrip", "recap"]),
      z.int().positive(),
    ),
  }),
});

async function environment() {
  const family = await runProcess("fc-match", ["-f", "%{family}", "Nimbus Sans:style=Bold"]);
  if (family.toString() !== "Nimbus Sans")
    throw new Error("Rail motion requires Nimbus Sans from URW Base 35");
  const failures: unknown[] = [];
  for (const python of ["python3", "/usr/bin/python3"]) {
    try {
      await runProcess(python, ["-B", "-c", "import cairo, numpy"]);
      return python;
    } catch (error) {
      failures.push(error);
    }
  }
  throw new AggregateError(
    failures,
    "Rail motion needs Python 3 with the packages in motion/requirements.txt",
  );
}

interface Renderer {
  readonly python: string;
  readonly timeline: string;
  readonly report: z.infer<typeof diagnostics>;
}

async function preview(renderer: Renderer, index: number, path: string) {
  if (!Number.isSafeInteger(index) || index < 0 || index >= renderer.report.frames)
    throw new Error("Rail motion: frame outside the film");
  const pixels = await runProcess(renderer.python, [
    "-B",
    film,
    renderer.timeline,
    "--frame",
    String(index),
  ]);
  if (pixels.byteLength !== 1920 * 1080 * 4) throw new Error("Rail motion: incomplete frame");
  const image = await runFfmpeg(
    [
      "-f",
      "rawvideo",
      "-pix_fmt",
      "bgr0",
      "-s:v",
      "1920x1080",
      "-i",
      "pipe:0",
      "-frames:v",
      "1",
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "pipe:1",
    ],
    pixels,
  );
  writeFileAtomic(path, image);
  return { frame: index, out: path, sha256: await fileDigest(path) };
}

export type RailMode =
  | { type: "check" }
  | { type: "frame"; index: number; out: string }
  | { type: "film"; out: string };

export type RailReport = z.infer<typeof diagnostics>;

export async function renderRail(
  takes: readonly Narration[],
  mode: RailMode,
  source: () => Promise<string>,
) {
  const sheet = railTimeline(takes);
  const python = await environment();
  const temp = mkdtempSync(join(tmpdir(), "rail-motion-"));
  try {
    const timeline = join(temp, "timeline.json");
    writeJsonAtomic(timeline, sheet);
    const raw = await runProcess(python, ["-B", film, timeline, "--check"]);
    const report = diagnostics.parse(JSON.parse(raw.toString()));
    const subtitles = railCaptions(sheet);
    if (mode.type === "check") return report;
    if (mode.type === "frame")
      return await preview({ python, timeline, report }, mode.index, mode.out);
    const original = await source();
    const captions = join(temp, "spoken.srt");
    writeFileAtomic(captions, subtitles.srt);
    const { out } = mode;
    const proof = await encodeRail({ python, film, timeline, original, captions, out, report });
    const base = out.slice(0, -4);
    const summary = {
      format: "rail-render-v1",
      originalSha256: await fileDigest(original),
      report,
      ...proof,
    };
    writeFileAtomic(`${base}.srt`, subtitles.srt);
    writeFileAtomic(`${base}.vtt`, subtitles.vtt);
    writeJsonAtomic(`${base}.motion.json`, summary);
    return { ...summary, out };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
