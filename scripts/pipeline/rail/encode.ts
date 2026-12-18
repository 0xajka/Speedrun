import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { childProcessEnv } from "../../../src/framework/env.ts";
import { ffmpegPath } from "../../../src/pipeline/audio/process.ts";
import { type RailMedia, verifyRail } from "./verify.ts";

interface RailInput extends RailMedia {
  readonly python: string;
  readonly film: string;
  readonly timeline: string;
}

function argumentsFor({ original, captions, out, report }: RailMedia) {
  return [
    "-nostdin",
    "-hide_banner",
    "-loglevel",
    "error",
    "-xerror",
    "-y",
    ...["-f", "rawvideo", "-pixel_format", "bgr0"],
    ...["-video_size", `${report.width}x${report.height}`, "-framerate", String(report.fps)],
    ...["-i", "-", "-i", resolve(original), "-i", resolve(captions)],
    ...["-map", "0:v:0", "-map", "1:a:0", "-map", "2:s:0"],
    ...["-map_metadata", "1", "-map_chapters", "1"],
    ...["-vf", "scale=out_color_matrix=bt709:out_range=tv"],
    ...["-c:v", "libx264", "-preset", "fast", "-threads", "3", "-crf", "16", "-pix_fmt", "yuv420p"],
    ...["-colorspace", "bt709", "-color_primaries", "bt709"],
    ...["-color_trc", "bt709", "-color_range", "tv"],
    ...["-c:a", "copy", "-c:s", "mov_text"],
    ...["-metadata:s:s:0", "language=eng", "-disposition:s:0", "0"],
    ...["-metadata", "title=Distance and displacement"],
    ...["-metadata:s:v:0", "handler_name=Motion graphics"],
    ...["-metadata:s:a:0", "language=eng", "-metadata:s:a:0", "handler_name=Narration"],
    "-movflags",
    "+faststart",
    out,
  ];
}

async function completed(child: ChildProcess, name: string) {
  let tail = "";
  child.stderr?.setEncoding("utf8").on("data", (text: string) => {
    tail = (tail + text).slice(-1500);
  });
  const [code, signal] = await once(child, "close");
  if (code !== 0)
    throw new Error(`encodeRail: ${name} exited with ${code ?? signal}: ${tail.trim()}`);
}

async function render(input: RailInput) {
  const env = childProcessEnv({});
  env.PYTHONDONTWRITEBYTECODE = "1";
  const renderer = spawn(input.python, [input.film, input.timeline], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const jobs = [completed(renderer, "renderer")];
  let encoder: ChildProcess | undefined;
  try {
    encoder = spawn(ffmpegPath(), argumentsFor(input), {
      env: childProcessEnv({}),
      stdio: [renderer.stdout, "ignore", "pipe"],
    });
    renderer.stdout.destroy();
    jobs.push(completed(encoder, "ffmpeg"));
    await Promise.all(jobs);
  } catch (error) {
    renderer.kill("SIGKILL");
    encoder?.kill("SIGKILL");
    await Promise.allSettled(jobs);
    throw error;
  }
}

export async function encodeRail(input: RailInput) {
  const target = resolve(input.out);
  await mkdir(dirname(target), { recursive: true });
  const directory = await mkdtemp(join(dirname(target), ".rail-"));
  const staged = { ...input, out: join(directory, "film.mp4") };
  try {
    await render(staged);
    const evidence = await verifyRail(staged);
    await rename(staged.out, target);
    return evidence;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
