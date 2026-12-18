import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeMono16k, ffmpegPath, runProcess } from "./process.ts";

describe("runProcess", () => {
  it("pipes stdin through and returns stdout", async () => {
    const out = await runProcess(
      process.execPath,
      ["-e", "process.stdin.pipe(process.stdout)"],
      new TextEncoder().encode("hello"),
    );
    expect(out.toString("utf8")).toBe("hello");
  });

  it("fails loudly with the exit code and stderr", async () => {
    await expect(
      runProcess(process.execPath, ["-e", "console.error('bad'); process.exit(3)"]),
    ).rejects.toThrow(/exited with 3: bad/);
  });

  it("fails loudly when the binary is missing", async () => {
    await expect(runProcess("/no/such/binary", [])).rejects.toThrow(/cannot start/);
  });
});

describe("ffmpegPath", () => {
  const saved = process.env.FFMPEG_PATH;
  afterEach(() => {
    if (saved === undefined) delete process.env.FFMPEG_PATH;
    else process.env.FFMPEG_PATH = saved;
  });

  it("views the decoded buffer as samples and isolates small or partial frames", async () => {
    const dir = mkdtempSync(join(tmpdir(), "decode-"));
    const bin = join(dir, "ffmpeg");
    const path = join(dir, "samples.raw");
    writeFileSync(bin, '#!/bin/sh\ncat "$5"\n', { mode: 0o700 });
    process.env.FFMPEG_PATH = bin;
    const assembled = vi.spyOn(Buffer, "concat");
    try {
      const samples = new Int16Array(Buffer.poolSize).fill(-3210);
      writeFileSync(path, samples);
      const decoded = await decodeMono16k(path);
      expect(Buffer.compare(Buffer.from(decoded.buffer), Buffer.from(samples.buffer))).toBe(0);
      for (const result of assembled.mock.results) {
        if (result.type === "return" && result.value.byteLength === samples.byteLength)
          expect(result.value.buffer === decoded.buffer).toBe(true);
      }
      writeFileSync(path, Buffer.from([255, 255, 9]));
      const partial = await decodeMono16k(path);
      expect(partial).toEqual(new Int16Array([-1]));
      expect(partial.buffer.byteLength).toBe(2);
    } finally {
      assembled.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads FFMPEG_PATH and falls back to ffmpeg on PATH", () => {
    process.env.FFMPEG_PATH = "/opt/ffmpeg";
    expect(ffmpegPath()).toBe("/opt/ffmpeg");
    delete process.env.FFMPEG_PATH;
    expect(ffmpegPath()).toBe("ffmpeg");
  });
});
