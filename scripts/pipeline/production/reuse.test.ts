import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { readJsonFile, writeFileAtomic } from "../../../src/pipeline/run/json-file.ts";
import { answer, course, flags, simulate } from "./exchange.test-support.ts";
import { locateProduction } from "./inspect.ts";
import { runProduction } from "./produce.ts";

it("restores a complete supplied course from its sealed run and detects tampering before starting", async () => {
  const { dir, root } = await simulate();
  const replay = ["--produce", "--replay", dir, "--out"];
  const lines: string[] = [];
  expect(await runProduction([...replay, "rebuilt"], root, (line) => lines.push(line))).toBe(0);
  const result = locateProduction(join(root, "rebuilt"));
  expect(result.state).toMatchObject({ mode: "replay", stage: "scripts" });
  expect(readJsonFile(join(result.dir, "06-exchanges.json"))).toEqual(
    readJsonFile(join(dir, "06-exchanges.json")),
  );
  expect(lines.some((line) => line.startsWith("session: "))).toBe(false);
  writeFileAtomic(join(dir, "recordings/recipe.json"), "{}");
  await expect(runProduction([...replay, "changed"], root, () => undefined)).rejects.toThrow(
    /integrity: changed/,
  );
  expect(existsSync(join(root, "changed"))).toBe(false);
});

it("binds matching answers from a sealed prefix to new receipts and asks for the rest", async () => {
  const { dir, root, requests } = await simulate();
  const last = join(dir, "exchange", "003.receipt.json");
  const lines: string[] = [];
  const retry = () =>
    runProduction([...flags, "--reuse-through", last], root, (line) => {
      lines.push(line);
      if (line.startsWith("session: ")) answer(line.slice("session: ".length), false);
    });
  expect(await retry()).toBe(0);
  expect(lines.filter((line) => line.startsWith("reused: "))).toHaveLength(3);
  expect(lines.filter((line) => line.startsWith("session: "))).toHaveLength(requests.length - 3);
  const result = locateProduction(join(root, "out"));
  expect(result.dir).not.toBe(dir);
  const receipt = readJsonFile(join(result.dir, "exchange", "001.receipt.json"));
  expect(receipt).toMatchObject({
    requestSha256: expect.not.stringMatching(requests[0]?.requestSha256 ?? ""),
    reusedRequestSha256: requests[0]?.requestSha256,
  });
  writeFileAtomic(join(dir, "exchange", "001.response.json"), "{}");
  await expect(retry()).rejects.toThrow(/integrity/);
});

it("replays a session's recorded writer calls without asking for new replies", async () => {
  const { dir, root } = await simulate();
  const lines: string[] = [];
  const command = [
    "--produce",
    "--course",
    course,
    "--replay",
    join(dir, "recordings"),
    "--stop-after",
    "scripts",
    "--out",
    "playback",
  ];
  expect(await runProduction(command, root, (line) => lines.push(line)), lines.join("\n")).toBe(0);
  const result = locateProduction(join(root, "playback"));
  expect(lines).toContain("script runner: REPLAY");
  expect(lines.some((line) => line.startsWith("session: "))).toBe(false);
  expect(readJsonFile(join(result.dir, "06-exchanges.json"))).toEqual(
    readJsonFile(join(dir, "06-exchanges.json")),
  );
});
