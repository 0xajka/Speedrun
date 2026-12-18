import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { atomDeps, meter } from "../../../src/pipeline/atoms/deps.ts";
import { captureAnswers } from "../../../src/pipeline/model/capture.ts";
import { serializeRecording } from "../../../src/pipeline/model/recording-file.ts";
import { contentModel } from "../../../src/pipeline/model/stand-ins/content-model/index.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import { scopeCourse } from "../../../src/pipeline/scoping/scope.ts";
import { productionArgs } from "./args.ts";
import { runProduction } from "./produce.ts";
import { runInWorkspace } from "./workspace.ts";

const dirs: string[] = [];
function setup() {
  const base = mkdtempSync(join(tmpdir(), "production-"));
  dirs.push(base);
  const flags = ["--produce", "--goal", "?", "--out", "out", "--replay", "."];
  const args = productionArgs(flags, base);
  const state = () => readJsonFile(join(args.out, "production.json"));
  return { base, args, flags, state };
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const quiet = () => undefined;

it("isolates failed reruns, records the failing stage and releases its lock", async () => {
  const { args, state } = setup();
  const saved: string[] = [];
  const result = await runInWorkspace(args, quiet, async (run) => {
    saved.push(run.dir);
    run.output.writeText("04-graph.mmd", "flowchart TD");
    run.include("audio");
    return { stage: "video", status: "ready" };
  });
  expect(result).toBe(0);
  const previous = saved[0] ?? "";
  expect(state()).toMatchObject({
    status: "ready",
    stage: "video",
    files: ["04-graph.mmd", "audio", "stage-costs.json"],
  });
  await expect(
    runInWorkspace(args, quiet, async (run) => {
      expect(run.dir).not.toBe(previous);
      run.step("evidence");
      run.output.write("03-atoms.json", { count: 0 });
      throw new Error("no recording");
    }),
  ).rejects.toThrow("no recording");
  expect(state()).toMatchObject({
    stage: "evidence",
    status: "failed",
    files: ["03-atoms.json", "stage-costs.json"],
  });
  expect(readFileSync(join(previous, "04-graph.mmd"), "utf8")).toBe("flowchart TD");
  expect(readJsonFile(join(previous, "run.json"))).toMatchObject({ status: "ready" });
  expect(existsSync(join(args.out, ".produce.lock"))).toBe(false);
});

it("excludes a competing writer without taking ownership of its lock", async () => {
  const { args, state } = setup();
  await runInWorkspace(args, quiet, async () => {
    await expect(
      runInWorkspace(args, quiet, async () => ({ status: "ready", stage: "video" })),
    ).rejects.toMatchObject({ code: "EEXIST" });
    expect(existsSync(join(args.out, ".produce.lock"))).toBe(true);
    expect(state()).toMatchObject({ status: "running", stage: "scope" });
    return { status: "stopped", stage: "scope" };
  });
  expect(state()).toMatchObject({ status: "stopped", stage: "scope" });
});

it("halts on an unclear replayed goal and accounts for the model call exactly once", async () => {
  const { base, flags, state } = setup();
  const captured = captureAnswers(contentModel);
  const deps = atomDeps({ driver: "recorded", runner: captured.runner, unknownPrice: "record" });
  await scopeCourse("?", [], { meter: meter(deps) });
  writeFileSync(join(base, "model.recording.json"), serializeRecording(captured.recording()));
  const logs: string[] = [];
  expect(await runProduction(flags, base, (l) => logs.push(l))).toBe(1);
  expect(state()).toMatchObject({
    mode: "replay",
    status: "blocked",
    stage: "scope",
    accounting: { calls: 1, usd: 0 },
    files: ["provider.json", "01-scope.json", "stage-costs.json"],
  });
  expect(logs).toContain("providers: offline replay");
});

it("fails closed if a model answer is missing from the recording", async () => {
  const { base, flags, state } = setup();
  writeFileSync(join(base, "model.recording.json"), serializeRecording(new Map()));
  await expect(runProduction(flags, base, quiet)).rejects.toThrow(/record|answer|replay/i);
  expect(state()).toMatchObject({ mode: "replay", status: "failed", stage: "scope" });
});
