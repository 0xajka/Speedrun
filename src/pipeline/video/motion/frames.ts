import sharp from "sharp";
import type { Scene, SceneContext } from "./scene-schema.ts";
import { frameAt, type Timeline } from "./timeline.ts";

export const FRAME_WIDTH = 1280;
export const FRAME_HEIGHT = 720;
export const FPS = 24;
export const frameCount = (timeline: Timeline) => Math.ceil(timeline.duration * FPS - 1e-7);

type Painter = (scene: Scene, progress: number, context: SceneContext) => string;

export async function rasterize(svg: string, scale: 1 | 2 = 1) {
  const width = FRAME_WIDTH * scale;
  const height = FRAME_HEIGHT * scale;
  const { data, info } = await sharp(Buffer.from(svg), {
    limitInputPixels: width * height,
  })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== width || info.height !== height || info.channels !== 3)
    throw new Error(`rasterize: expected ${width}x${height} RGB`);
  return data;
}

export function checkFrameWorkers(workers: number, stage: string) {
  if (Number.isSafeInteger(workers) && workers > 0 && workers <= 8) return;
  throw new Error(`${stage}: invalid concurrency. Use an integer between 1 and 8`);
}

export async function* videoFrames(
  timeline: Timeline,
  concurrency: number,
  paint: Painter,
  raster: typeof rasterize = rasterize,
): AsyncGenerator<Buffer> {
  checkFrameWorkers(concurrency, "videoFrames");
  const count = frameCount(timeline);
  let previous: { svg: string; data: Promise<Buffer> } | undefined;
  for (let i = 0; i < count; i += concurrency) {
    const pending = Array.from({ length: Math.min(count - i, concurrency) }, async (_, j) => {
      const { clip, progress, context } = frameAt(timeline.clips, (i + j) / FPS);
      const svg = paint(clip.scene, progress, context);
      if (!previous || previous.svg !== svg) previous = { svg, data: raster(svg) };
      return previous.data;
    });
    yield* await Promise.all(pending);
  }
}
