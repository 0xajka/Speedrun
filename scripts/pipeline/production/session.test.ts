import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { z } from "zod";
import { readJsonFile, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { inspectProduction, locateProduction } from "./inspect.ts";
import { runProduction } from "./produce.ts";

const request = z.object({
  label: z.string(),
  model: z.string(),
  user: z.string(),
  requestSha256: z.string(),
  responseFile: z.string(),
});

const answers = new Map<string, object>([
  [
    "classifier",
    {
      kind: "interest",
      unclear: false,
      freshness: "stable",
      subjects: ["maps"],
      requestLanguage: "en",
      needs: [],
    },
  ],
  [
    "scoper",
    {
      goal: "After this course I can follow a map.",
      anchor: null,
      audience: "beginner",
      startsFrom: "everyday language",
      depth: "working",
      inScope: ["Map symbols"],
      outOfScope: ["Coordinates"],
      deadline: null,
      role: "learner",
      evidence: "Find a bus stop",
      missing: [],
      question: null,
      choices: [],
    },
  ],
  [
    "outliner",
    {
      title: "How Maps Work",
      units: [{ title: "Reading maps", topics: [{ name: "Symbols", anchor: "p1" }] }],
    },
  ],
  [
    "prerequisite planning",
    {
      foundations: [{ label: "o2", name: "Match two shapes", unit: "Shapes" }],
      roots: [{ objective: "o2", startingPoint: "Spot two identical squares." }],
      edges: [{ objective: "o1", needs: "o2", reason: "Match the symbol to its key." }],
    },
  ],
]);

it("starts from a goal and a local article, then reproduces the prerequisite plan offline", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "goal-session-"));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const source = join(cwd, "map.html");
  writeFileSync(source, "<title>Maps</title><p>Look up each shape in the map key.</p>");
  writeJsonAtomic(join(cwd, "library.json"), [
    { url: "https://example.org/maps", file: "map.html" },
  ]);
  const args = ["--produce", "--goal", "How do I read maps?", "--stop-after", "prerequisites"];
  const labels: string[] = [];
  const respond = (line: string) => {
    if (!line.startsWith("session: ")) return;
    const file = line.slice("session: ".length);
    const q = request.parse(readJsonFile(file));
    expect(q.model).toMatch(/^session\//u);
    if (q.label === "scoper") expect(q.user).toContain("Look up each shape");
    labels.push(q.label);
    writeJsonAtomic(join(dirname(file), q.responseFile), {
      author: "tester",
      requestSha256: q.requestSha256,
      result: answers.get(q.label),
    });
  };
  const local = [...args, "--session", "--sources", "library.json", "--out", "out"];
  expect(await runProduction(local, cwd, respond)).toBe(0);
  expect(labels).toEqual([...answers.keys()]);
  expect(await inspectProduction(["--inspect", "out", "--verify"], cwd)).toMatchObject({
    mode: "session",
    stage: "prerequisites",
    accounting: { calls: 4, unpriced: 4, usd: 0 },
  });
  const { dir } = locateProduction(join(cwd, "out"));
  rmSync(source);
  const replay = [...args, "--replay", join(dir, "recordings"), "--out", "replay"];
  expect(await runProduction(replay, cwd, respond)).toBe(0);
  const rerun = locateProduction(join(cwd, "replay"));
  expect(readJsonFile(join(rerun.dir, "01-prerequisites.json"))).toEqual(
    readJsonFile(join(dir, "01-prerequisites.json")),
  );
  const direct = ["--produce", "--replay", "out", "--out", "direct"];
  expect(await runProduction(direct, cwd, respond)).toBe(0);
  const restored = locateProduction(join(cwd, "direct"));
  expect(restored.state).toMatchObject({ mode: "replay", stage: "prerequisites" });
  expect(readJsonFile(join(restored.dir, "01-prerequisites.json"))).toEqual(
    readJsonFile(join(dir, "01-prerequisites.json")),
  );
  expect(labels).toHaveLength(4);
});
