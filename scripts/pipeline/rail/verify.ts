import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { ffmpegPath, runFfmpeg, runProcess } from "../../../src/pipeline/audio/process.ts";
import { fileDigest } from "../../../src/pipeline/video/motion/render.ts";

export interface RailMedia {
  readonly original: string;
  readonly captions: string;
  readonly out: string;
  readonly report: {
    readonly width: number;
    readonly height: number;
    readonly fps: number;
    readonly frames: number;
    readonly duration: number;
  };
}

const streamFields = z.enum([
  "codec_name",
  "codec_type",
  "width",
  "height",
  "pix_fmt",
  "r_frame_rate",
  "start_time",
  "duration",
  "nb_frames",
]);
const stream = z.partialRecord(streamFields, z.union([z.string(), z.number()]));
const chapter = z
  .looseRecord(z.enum(["start_time", "end_time"]), z.string())
  .and(z.object({ tags: z.object({ title: z.string() }).optional() }));
const media = z.object({ streams: z.array(stream), chapters: z.array(chapter) });

export function ffprobePath() {
  const target = ffmpegPath();
  return /(?:^|[/\\])ffmpeg(?:\.exe)?$/iu.test(target)
    ? target.replace(/ffmpeg(\.exe)?$/iu, "ffprobe$1")
    : "ffprobe";
}

async function probe(path: string) {
  const output = await runProcess(ffprobePath(), [
    "-v",
    "error",
    "-show_entries",
    `stream=${streamFields.options.join(",")}:chapter=start_time,end_time:chapter_tags=title`,
    "-of",
    "json",
    resolve(path),
  ]);
  return media.parse(JSON.parse(output.toString("utf8")));
}

function verifyVideo(streams: z.infer<typeof stream>[], report: RailMedia["report"]) {
  const video = streams.find((s) => s.codec_type === "video");
  if (video?.codec_name !== "h264" || video.pix_fmt !== "yuv420p")
    throw new Error("verifyRail: expected H.264 video in yuv420p");
  if (video.width !== report.width || video.height !== report.height)
    throw new Error(`verifyRail: expected ${report.width}x${report.height} video`);
  if (video.r_frame_rate !== `${report.fps}/1` || Number(video.nb_frames) !== report.frames)
    throw new Error(`verifyRail: expected ${report.frames} frames at ${report.fps} fps`);
  const duration = Number(video.duration);
  if (Number(video.start_time) !== 0 || !(Math.abs(duration - report.duration) < 1 / report.fps))
    throw new Error("verifyRail: video timing differs from the timeline");
  return duration;
}

async function audioDigest(path: string) {
  const hash = await runFfmpeg([
    "-nostdin",
    "-i",
    resolve(path),
    ...["-map", "0:a:0", "-c:a", "copy", "-f", "hash", "-hash", "sha256", "-"],
  ]);
  const digest = /^SHA256=([a-f0-9]{64})$/u.exec(hash.toString("utf8").trim())?.[1];
  if (!digest) throw new Error("verifyRail: invalid AAC hash");
  return digest;
}

function cues(srt: string) {
  return srt
    .trim()
    .replaceAll("\r\n", "\n")
    .split(/\n\s*\n/u)
    .map((block) => {
      const [, timing, ...lines] = block.split("\n");
      const text = lines.join(" ").trim().replace(/\s+/gu, " ");
      if (!timing || !text) throw new Error("verifyRail: invalid SRT cue");
      return { timing, text };
    });
}

async function verifyCaptions({ out, captions }: RailMedia) {
  const decoded = await runFfmpeg(["-nostdin", "-i", out, "-map", "0:s:0", "-f", "srt", "-"]);
  const actual = cues(decoded.toString("utf8"));
  if (!isDeepStrictEqual(actual, cues(await readFile(captions, "utf8"))))
    throw new Error("verifyRail: caption timing or text changed");
  return {
    captionsWithIdenticalTimingAndText: actual.length,
    captionedWords: actual.reduce((count, cue) => count + cue.text.split(" ").length, 0),
  };
}

export async function verifyRail(input: RailMedia) {
  const { out, original, report } = input;
  const source = await probe(original);
  const { streams, chapters } = await probe(out);
  const duration = verifyVideo(streams, report);
  const audio = streams.find((s) => s.codec_type === "audio");
  const narration = source.streams.find((s) => s.codec_type === "audio");
  if (audio?.codec_name !== "aac" || !isDeepStrictEqual(audio, narration))
    throw new Error("verifyRail: AAC stream metadata changed");
  if (
    Number(audio.start_time) !== 0 ||
    !(Math.abs(Number(audio.duration) - report.duration) <= 0.12)
  )
    throw new Error("verifyRail: narration duration differs from the timeline");
  if (!isDeepStrictEqual(source.chapters, chapters))
    throw new Error("verifyRail: chapters changed");
  if (streams.find((s) => s.codec_type === "subtitle")?.codec_name !== "mov_text")
    throw new Error("verifyRail: missing mov_text captions");
  const identicalAudioAacSha256 = await audioDigest(original);
  if ((await audioDigest(out)) !== identicalAudioAacSha256)
    throw new Error("verifyRail: AAC bytes changed");
  const counts = await verifyCaptions(input);
  await runFfmpeg([
    "-nostdin",
    "-xerror",
    "-i",
    out,
    ...["-map", "0:v:0", "-map", "0:a:0"],
    "-f",
    "null",
    "-",
  ]);
  return {
    motionVideoSha256: await fileDigest(out),
    identicalAudioAacSha256,
    ...counts,
    duration,
    streams,
    chapters,
  };
}
