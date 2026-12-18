import { createHash } from "node:crypto";
import { lstatSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, sep } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { runFfmpeg } from "../../../src/pipeline/audio/process.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import { loadArtwork } from "../../../src/pipeline/video/motion/academic.ts";
import { journeyPoint } from "../../../src/pipeline/video/motion/journey.ts";
import { fileDigest } from "../../../src/pipeline/video/motion/render.ts";
import { routePoint } from "../../../src/pipeline/video/motion/route.ts";
import { renderScene } from "../../../src/pipeline/video/motion/scene.ts";
import { renderableScene } from "../../../src/pipeline/video/motion/scene-schema.ts";
import { frameAt } from "../../../src/pipeline/video/motion/timeline.ts";

const clip = z.object({
  start: z.number().nonnegative(),
  end: z.number().positive(),
  speechEnd: z.number().positive(),
  reveal: z.number().nullable(),
  cell: z.string(),
  topic: z.string().max(4096),
  sources: z.array(z.string()),
  scene: renderableScene,
  routeStops: z.array(z.number().min(0).max(1)).min(2).max(6).optional(),
});

const rail = z.object({ scene: z.object({ kind: z.literal("rail") }) });
const proof = z.object({
  format: z.literal("rail-render-v1"),
  motionVideoSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  report: z.object({ frames: z.int().positive() }),
});

async function railFrame(dir: string, frame: number) {
  const video = join(dir, "lesson.mp4");
  const metadata = proof.parse(readJsonFile(join(dir, "lesson.motion.json")));
  if (!Number.isSafeInteger(frame) || frame < 0 || frame >= metadata.report.frames)
    throw new Error("inspect: invalid rail frame");
  if (!lstatSync(video).isFile() || (await fileDigest(video)) !== metadata.motionVideoSha256)
    throw new Error("inspect: changed rail film");
  const image = await runFfmpeg([
    "-nostdin",
    "-xerror",
    ...["-f", "mov", "-protocol_whitelist", "file", "-i", video, "-map", "0:v:0"],
    ...["-vf", `select=eq(n\\,${frame})`, "-frames:v", "1"],
    ...["-f", "image2pipe", "-vcodec", "png", "pipe:1"],
  ]);
  if (!image.byteLength) throw new Error("inspect: missing frame in rail film");
  return image;
}

function writeStill(path: string, dir: string, data: Buffer) {
  const folder = realpathSync(dirname(path));
  const fromRun = relative(realpathSync(dir), folder);
  if (fromRun !== ".." && !fromRun.startsWith(`..${sep}`))
    throw new Error("inspect: choose a still destination outside this run");
  const file = join(folder, basename(path));
  writeFileSync(file, data, { flag: "wx" });
  return { file, sha256: createHash("sha256").update(data).digest("hex") };
}

interface Preview {
  readonly seconds: number;
  readonly frame: number;
  readonly dir: string;
  readonly path: string | undefined;
}

async function railStill({ path, dir, frame }: Preview) {
  if (!path) return {};
  if (extname(path) !== ".png") throw new Error("inspect: export rail frames as PNG");
  return { still: writeStill(path, dir, await railFrame(dir, frame)) };
}

export async function snapshot(shot: unknown, preview: Preview) {
  if (rail.safeParse(shot).success) return railStill(preview);
  const { seconds, dir, path } = preview;
  const parsed = clip.safeParse(shot);
  if (!parsed.success) {
    if (!path) return {};
    throw new Error("inspect: this shot has no renderable scene or speech timing");
  }
  const { data } = parsed;
  if (
    seconds < data.start ||
    seconds >= data.end ||
    data.speechEnd <= data.start ||
    data.speechEnd > data.end
  )
    throw new Error("inspect: time is inconsistent with this shot");
  const { progress, context } = frameAt([data], seconds);
  const { scene } = data;
  const point =
    scene.kind === "route" && context.routeStops
      ? { ...routePoint(scene, progress, context.routeStops), distanceUnit: scene.unit }
      : scene.kind === "journey"
        ? {
            ...journeyPoint(scene, progress),
            timeUnit: scene.timeUnit,
            distanceUnit: scene.distanceUnit,
          }
        : undefined;
  if (!path) return { progress, point };
  const visual =
    scene.kind === "academic"
      ? { ...context, artwork: await loadArtwork(join(dir, "artwork"), [scene]) }
      : context;
  const svg = Buffer.from(renderScene(scene, progress, visual));
  const dataOut = extname(path) === ".png" ? await sharp(svg).png().toBuffer() : svg;
  return { progress, point, still: writeStill(path, dir, dataOut) };
}
