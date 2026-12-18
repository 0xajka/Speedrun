import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { atomDeps } from "../../../src/pipeline/atoms/deps.ts";
import { contentModel } from "../../../src/pipeline/model/stand-ins/content-model/index.ts";
import type { ModelRunner } from "../../../src/pipeline/model/types.ts";
import { readJsonFile, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { productionArgs } from "./args.ts";
import { designFixture } from "./design-fixtures.test-support.ts";
import { generate } from "./produce.ts";
import { runInWorkspace } from "./workspace.ts";

const folders: string[] = [];
afterEach(() => {
  for (const d of folders.splice(0)) rmSync(d, { recursive: true, force: true });
});

const lesson = "A-1";
const topic = "A-1::recall";
const cue = "Which group goes on the bottom of the fraction for recall?";
const topicText = [
  "Recall tells you how much of the real spam a filter caught. Include the junk that slipped through to your inbox.",
  `Say six spam messages got caught and six more slipped through to the inbox. ${cue}`,
  "Recall counts all twelve messages because each miss still counts as spam. Six hits out of twelve give you half.",
];
const course = {
  courseName: "Finding spam",
  courseCode: "A",
  units: [
    {
      unit: 1,
      title: "Messages",
      lessons: [
        {
          id: lesson,
          title: "Which messages count?",
          statement: "Count all the spam.",
          curriculumExcerpt: "A.1. Include every missed message.",
          introMisconception: null,
          atoms: [],
          topics: [
            {
              id: topic,
              term: "Recall",
              grain: "standalone",
              parentId: null,
              definition: topicText[0],
              atoms: [
                "Recall measures the share of spam messages a filter catches.",
                "A spam filter catches six messages and misses six of the twelve spam messages.",
              ],
              example: null,
              closing: { mode: "bound", scopeLimit: "Count every missed spam message." },
            },
          ],
        },
      ],
    },
  ],
};

const replies: ModelRunner = async (r) => {
  const fixture = designFixture(r);
  if (fixture) {
    return {
      text: JSON.stringify(fixture),
      model: r.model,
      stopReason: "end_turn",
      usage: { inputTokens: 42, outputTokens: 82, cacheReadTokens: 0, cacheWriteTokens: 0 },
    };
  }
  if (r.agent !== "scriptWriter" && r.agent !== "surgicalEditor") return contentModel(r);
  const marker = '<!-- lea-cases {"examples": []} -->';
  return {
    text: [...topicText, marker].join("\n\n"),
    model: r.model,
    stopReason: "end_turn",
    usage: { inputTokens: 42, outputTokens: 82, cacheReadTokens: 0, cacheWriteTokens: 0 },
  };
};

async function run(runner: ModelRunner, session = false) {
  const root = mkdtempSync(join(tmpdir(), "produce-course-"));
  folders.push(root);
  writeJsonAtomic(join(root, "course.json"), course);
  const args = productionArgs(
    [
      "--course",
      "course.json",
      ...(session ? ["--session"] : ["--replay", "."]),
      "--produce",
      "--out",
      "out",
      "--stop-after",
      "scripts",
    ],
    root,
  );
  const driver = { driver: "recorded", unknownPrice: "record", runner } as const;
  const forbidden = async () => {
    throw new Error("offline course attempted research");
  };
  const deps = { ...atomDeps(driver), search: forbidden, readPage: forbidden };
  const providers = {
    driver,
    deps,
    save: () => undefined,
    webRecording: () => ({ searches: new Map(), pages: new Map() }),
  };
  const lines: string[] = [];
  let dir = "";
  const code = await runInWorkspace(
    args,
    (line) => lines.push(line),
    async (attempt) => {
      dir = attempt.dir;
      return generate({ args, run: attempt, providers });
    },
  );
  return { code, lines, file: (name: string) => join(dir, name) };
}

it("writes the screened text and retrieval exchange in playback order from a supplied course", async () => {
  const { code, file, lines } = await run(replies);
  expect(code, lines.join("\n")).toBe(0);
  expect(lines).toContain("script runner: REPLAY");
  expect(lines).not.toContain("script runner: LIVE");
  expect(readJsonFile(file("06-exchanges.json"))).toMatchObject([
    { id: topic, check: { kind: "applyLimit" }, exchange: { cue, answer: topicText[2] } },
  ]);
  expect(readFileSync(file("scripts/001-recall.txt"), "utf8").trim()).toBe(topicText.join("\n\n"));
  expect(existsSync(file("audio"))).toBe(false);
  expect(existsSync(file("03-evidence.json"))).toBe(false);
  expect(readJsonFile(file("run.json"))).toMatchObject({ status: "stopped", stage: "scripts" });
});
it("exports a standalone explanation without inserting a retrieval exchange", async () => {
  const { code, file, lines } = await run(async (request) => {
    const reply = await replies(request);
    return { ...reply, text: reply.text.replace(cue, "That adds up to twelve pieces of spam.") };
  });
  expect(code, lines.join("\n")).toBe(0);
  expect(readJsonFile(file("06-exchanges.json"))).toMatchObject([{ id: topic, exchange: null }]);
  expect(readFileSync(file("scripts/001-recall.txt"), "utf8")).not.toContain("?");
  expect(readJsonFile(file("06-screens.json"))).toMatchObject([
    { id: topic, screen: { pass: true } },
  ]);
});

it("withholds narration rejected by the separate output screen", async () => {
  const { code, file } = await run(async (request) => {
    const answer = await replies(request);
    if (request.label.startsWith("output-screen "))
      return {
        ...answer,
        text: JSON.stringify({
          verdict: "fail",
          findings: [{ field: "script", quote: cue, reason: "unsupported" }],
        }),
      };
    return answer;
  });
  expect(code).toBe(1);
  expect(readJsonFile(file("run.json"))).toMatchObject({
    stage: "scripts",
    reason: expect.stringMatching(/Output screen/),
  });
  expect(existsSync(file("scripts"))).toBe(false);
});

it("repairs a spoken quiz before screening fresh short videos and keeps the check separate", async () => {
  const corrected = "That adds up to twelve pieces of spam.";
  const edits: string[] = [];
  const { code, file, lines } = await run(async (request) => {
    if (request.agent === "scriptWriter") expect(request.system).toContain("Never ask a question");
    const answer = await replies(request);
    if (request.agent !== "surgicalEditor") return answer;
    edits.push(request.user);
    return { ...answer, text: answer.text.replace(cue, corrected) };
  }, true);
  expect(code, lines.join("\n")).toBe(0);
  expect(edits.join(" ")).toContain("Replace every question");
  expect(readFileSync(file("scripts/001-recall.txt"), "utf8").trim()).toBe(
    topicText.join("\n\n").replace(cue, corrected),
  );
  expect(readJsonFile(file("06-exchanges.json"))).toMatchObject([
    { id: topic, exchange: null, check: { kind: "applyLimit" } },
  ]);
});

it("holds back a fresh lesson when every attempted repair still asks the listener", async () => {
  const { code, file } = await run(replies, true);
  expect(code).toBe(1);
  expect(existsSync(file("scripts"))).toBe(false);
  expect(readJsonFile(file("run.json"))).toMatchObject({ status: "blocked", stage: "scripts" });
});

it.each([
  ["coverage", "Restore the missing objective"],
  ["clarity", "Rewrite the unclear step"],
  ["transfer", "changed case"],
  ["instruction", "Model the complete reasoning"],
  ["relevance", "Remove the identified tangent"],
  ["depth", "Teach the missing causal"],
])("restarts every review after a %s repair", async (stage, fix) => {
  const labels: string[] = [];
  const failed =
    stage === "clarity" || stage === "transfer"
      ? "clarity review"
      : `instruction review (${stage})`;
  const draft = "That adds up to twelve pieces of spam.";
  const revision = "All twelve count because all twelve are spam.";
  const { code, lines, file } = await run(async (r) => {
    labels.push(r.label);
    const answer = await replies(r);
    if (r.agent === "scriptWriter") return { ...answer, text: answer.text.replace(cue, draft) };
    if (r.agent === "surgicalEditor") {
      expect(r.system).toContain("Revise a teaching narration");
      expect(r.system).toContain("Add no new facts or cases.");
      expect(r.user).toContain(fix);
      expect(r.user).toContain("A.1. Include every missed message.");
      return { ...answer, text: answer.text.replace(cue, revision) };
    }
    if (r.label !== failed || !r.user.includes(draft)) return answer;
    if (stage === "transfer")
      return { ...answer, text: JSON.stringify({ ...JSON.parse(answer.text), transfer: null }) };
    const text = answer.text
      .replace('"pass":true', '"pass":false')
      .replace("Fixture covers this objective.", "Show why each miss counts.");
    return { ...answer, text };
  }, true);
  expect(code, lines.join("\n")).toBe(0);
  const edit = labels.indexOf("surgical edit");
  expect(edit).toBeGreaterThan(0);
  expect(labels[edit - 1]).toBe(failed);
  expect(labels.slice(edit + 1)).toEqual([
    "instruction review (coverage)",
    "verify narrated claims",
    "weigh interacting ideas",
    "check case alignment",
    "check teaching moves (topic)",
    "clarity review",
    "instruction review (instruction)",
    "instruction review (relevance)",
    "instruction review (depth)",
    expect.stringMatching(/^output-screen/),
  ]);
  expect(readFileSync(file("scripts/001-recall.txt"), "utf8")).toContain(revision);
});
