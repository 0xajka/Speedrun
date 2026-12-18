import { describe, expect, it } from "vitest";
import { board, take } from "./fixtures.test-support.ts";
import { FPS, frameCount, rasterize, videoFrames } from "./frames.ts";
import { assembleTimeline } from "./timeline.ts";

const timeline = assembleTimeline([take()], board());

describe("frame stream", () => {
  it("preserves frame order at bounded concurrency, reuses holds and rounds up the final frame", async () => {
    let active = 0;
    let max = 0;
    let calls = 0;
    const stream = videoFrames(
      timeline,
      3,
      (_, progress) => String(progress),
      async (svg) => {
        active++;
        max = Math.max(active, max);
        calls++;
        await Promise.resolve();
        active--;
        return Buffer.from(svg);
      },
    );
    const first = await stream.next();
    expect(first.value?.toString()).toBe("0");
    expect(calls).toBe(3);
    const values = [0];
    for await (const frame of stream) values.push(Number(frame.toString()));
    expect(values).toHaveLength(Math.ceil(timeline.duration * FPS));
    expect(values).toHaveLength(frameCount(timeline));
    expect(values[FPS]).toBeCloseTo(1 / 2.5);
    expect(values[2.5 * FPS]).toBe(0);
    expect(values.at(-1)).toBe(1);
    expect(max).toBe(3);
    expect(calls).toBe(4.5 * FPS + 1);
  });
  it("propagates a raster failure without reading the rest of the timeline", async () => {
    let calls = 0;
    const stream = videoFrames(
      timeline,
      2,
      (_, progress) => String(progress),
      async () => {
        calls++;
        throw new Error("bad image");
      },
    );
    await expect(stream.next()).rejects.toThrow("bad image");
    expect(calls).toBe(2);
  });
  it("decodes a frame into packed RGB and rejects a missized frame", async () => {
    const svg = (w: number) =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="720"><rect width="100%" height="100%" fill="#ff8040"/></svg>`;
    const frame = await rasterize(svg(1280));
    expect(frame.length).toBe(1280 * 720 * 3);
    expect(frame.subarray(0, 3)).toEqual(Buffer.from([255, 128, 64]));
    await expect(rasterize(svg(640))).rejects.toThrow(/1280/);
  });
  it.each([0, 1.4, 9, Number.NaN])("rejects invalid parallelism %j", async (n) => {
    await expect(videoFrames(timeline, n, () => "").next()).rejects.toThrow(/concurrency/);
  });
});
