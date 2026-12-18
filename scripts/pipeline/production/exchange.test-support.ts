import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, expect } from "vitest";
import { z } from "zod";
import { passingReply } from "../../../src/pipeline/judges/judge-replies.ts";
import { readJsonFile, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { designFixture } from "./design-fixtures.test-support.ts";
import { runProduction } from "./produce.ts";

export const course = join(import.meta.dirname, "../fixtures/rail-course.json");
export const scripts = z
  .array(z.string())
  .parse(readJsonFile(join(dirname(course), "rail-scripts.json")));
const folders: string[] = [];
export const flags = ["--produce", "--session", "--course", course, "--out", "out"];
export const request = z.looseObject({
  agent: z.string(),
  label: z.string(),
  requestSha256: z.string(),
  responseFile: z.string(),
  system: z.string(),
  user: z.string(),
});

export function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "agent-session-"));
  folders.push(dir);
  return dir;
}

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

export function answer(path: string, edit: boolean) {
  const item = request.parse(readJsonFile(path));
  const reply = {
    author: item.agent,
    requestSha256: item.requestSha256,
    result: result(item, edit),
  };
  writeJsonAtomic(join(dirname(path), item.responseFile), reply);
  return item;
}

export async function simulate(edit = false, input = course, shortClips = true) {
  const root = workspace();
  const log: string[] = [];
  const requests: z.infer<typeof request>[] = [];
  const code = await runProduction(
    [
      ...flags.map((arg) => (arg === course ? input : arg)),
      ...(shortClips ? [] : ["--continuous"]),
    ],
    root,
    (line) => {
      log.push(line);
      if (line.startsWith("session: ")) requests.push(answer(line.slice("session: ".length), edit));
    },
  );
  expect(code, log.join("\n")).toBe(0);
  const dir = log[0]?.slice("run: ".length) ?? "";
  return { root, dir, log, requests };
}

function result(item: z.infer<typeof request>, edit: boolean) {
  const fixture = designFixture(item);
  if (fixture) return fixture;
  if (item.agent !== "scriptWriter" && item.agent !== "surgicalEditor")
    return JSON.parse(passingReply(item));
  const index =
    item.agent === "surgicalEditor" || item.label.includes("4ea3add")
      ? 0
      : item.label.includes("d46db7b")
        ? 1
        : 2;
  const example = ["a model train", "a track inspector"][index];
  const metadata = JSON.stringify({ examples: example ? [example] : [] });
  const text = edit && index === 0 && item.agent === "scriptWriter" ? "Wrong." : scripts[index];
  return `${text}\n<!-- lea-cases ${metadata} -->`;
}
