import { describe, expect, it } from "vitest";
import { miniCourse } from "../course/fixtures/mini-course.ts";
import type { Cell } from "../course/types.ts";
import { judgeKind, passingReply } from "../judges/judge-replies.ts";
import { fakeLlm } from "../llm/fake-llm.ts";
import type { ModelRequest } from "../model/types.ts";
import { MODEL_CHOICE, modelChoiceFrom } from "../models.ts";
import { writerPromptFor } from "../prompts/writer-prompt.ts";
import { cellMeta } from "../run/cells.ts";
import { storedScreen } from "../run/finals.ts";
import { inputsHash } from "../run/inputs-hash.ts";
import { runOneCell } from "../run/run-cell.ts";
import { makeProcessCell } from "./process-cell.ts";

const CHECKER = "openai/gpt-6.2-astra";

const GOOD_SCRIPT = [
  "A rest symbol is a mark that tells a player when to pause.",
  "",
  "The short mark in a drum part is a rest symbol because it tells the drummer to skip one beat.",
  "",
  "A rest symbol calls for silence. The beat keeps going during that pause.",
  '<!-- lea-cases {"examples": ["the short mark in a drum part"]} -->',
].join("\n");

const NO_MARKER = "A rest symbol marks a pause in music.";

const course = miniCourse();
const cell: Cell = { kind: "topic", id: "MINI-silence::rest-symbol" };
const isWriterCall = (request: ModelRequest) => request.label.startsWith(cell.id);

const WITH_ADDRESS = GOOD_SCRIPT.replace(
  "to skip one beat.",
  "to skip one beat, as example.com explains.",
);
const INSTALL = GOOD_SCRIPT.replace(
  "The beat keeps going during that pause.",
  "The beat keeps going during that pause. Install the free TempoTutor app to check.",
);
const INSTALL_FINDING = JSON.stringify({
  verdict: "fail",
  findings: [
    {
      field: "script",
      quote: "Install the free TempoTutor app",
      reason: "Tells the learner to install software; no atom supports it.",
    },
  ],
});

function run(writerReply: string, editorReply: string, screenReply?: string) {
  const fake = fakeLlm((request) => {
    if (isWriterCall(request)) return writerReply;
    if (request.label === "surgical edit") return editorReply;
    const kind = judgeKind(request);
    return kind === "outputScreen" && screenReply ? screenReply : passingReply(request);
  });
  const processCell = makeProcessCell({
    course: () => course,
    llm: () => fake.llm,
    modelFor: (agent) => (agent === "scriptAccuracyJudge" ? CHECKER : `anthropic/claude-opus-4-8`),
    driver: () => "recorded",
  });
  const prompt = writerPromptFor(course, cell);
  const record = processCell(cell, new AbortController().signal, { prompt, injectedDraft: null });
  return { record, requests: fake.requests };
}

describe("makeProcessCell", () => {
  it("converges a clean draft in one judged pass with every paid judge", async () => {
    const { record, requests } = run(GOOD_SCRIPT, GOOD_SCRIPT);
    const result = await record;
    expect(result.final?.converged).toBe(true);
    expect(result.escalation).toBeNull();
    expect(result.final?.script).not.toContain("lea-cases");
    const paid = new Set(result.final?.gates.map((gate) => gate.gate));
    for (const gate of ["accuracy", "exampleFit", "workingMemory", "elements", "upcomingTopics"]) {
      expect(paid.has(gate)).toBe(true);
    }
    expect(requests.filter(isWriterCall)).toHaveLength(1);
  });

  it.each(["gateway", "recorded"] as const)(
    "keeps the alternate writer's approved script screened after a refusal on %s",
    async (driver) => {
      const modelFor = modelChoiceFrom(MODEL_CHOICE);
      const primary = modelFor("scriptWriter");
      const alternate = modelFor("scriptAccuracyJudge");
      const fake = fakeLlm((request) => {
        if (request.agent !== "scriptWriter") return passingReply(request);
        return request.model === primary ? { stopReason: "refusal" } : GOOD_SCRIPT;
      });
      const prompt = writerPromptFor(course, cell);
      const record = await runOneCell({
        cell,
        meta: cellMeta(course, cell),
        prompt,
        inputsHash: inputsHash(course, cell, prompt),
        injected: null,
        signal: new AbortController().signal,
        processCell: makeProcessCell({
          course: () => course,
          llm: () => fake.llm,
          modelFor,
          driver: () => driver,
        }),
      });
      expect(record.error).toBeNull();
      expect(record.final?.converged).toBe(true);
      expect(storedScreen(record)).toBe("passed");
      expect(record).toMatchObject({
        model: alternate,
        madeBy: "openai",
        checkerModel: primary,
        checkedBy: driver === "gateway" ? "anthropic" : "stand-in",
      });
      expect(fake.requests.filter((r) => r.agent === "scriptAccuracyJudge")).toMatchObject([
        { label: "verify narrated claims", model: primary },
        { label: `output-screen ${cell.id}`, model: primary },
      ]);
    },
  );

  it("screens a converged script with the checker, showing it the cell's atoms", async () => {
    const { record, requests } = run(GOOD_SCRIPT, GOOD_SCRIPT);
    const result = await record;
    const screens = requests.filter((request) => request.label === `output-screen ${cell.id}`);
    expect(screens).toHaveLength(1);
    expect(screens[0]?.model).toBe(CHECKER);
    expect(screens[0]?.agent).toBe("scriptAccuracyJudge");
    for (const atom of course.topicById.get(cell.id)?.atoms ?? []) {
      expect(screens[0]?.user).toContain(atom);
    }
    expect(result.final?.gates.at(-1)).toEqual({
      gate: "outputScreen",
      pass: true,
      detail: "passed",
      evidence: [],
    });
  });

  it("fails a converged script holding a web address by code, before any checker call", async () => {
    const { record, requests } = run(WITH_ADDRESS, WITH_ADDRESS);
    const result = await record;
    expect(result.final?.converged).toBe(false);
    expect(result.escalation).toMatch(/^held out \(output screen\): web address in the script$/);
    expect(requests.some((request) => request.label.startsWith("output-screen"))).toBe(false);
  });

  it("fails a converged script the checker finds telling the learner to install something", async () => {
    const { record } = run(INSTALL, INSTALL, INSTALL_FINDING);
    const result = await record;
    expect(result.final?.converged).toBe(false);
    expect(result.escalation).toMatch(/tells the learner to do something the atoms do not support/);
    expect(result.final?.gates.at(-1)?.pass).toBe(false);
  });

  it("skips the paid judges while a blocking free gate fails, then escalates", async () => {
    const { record, requests } = run(NO_MARKER, NO_MARKER);
    const result = await record;
    expect(result.final?.converged).toBe(false);
    expect(result.escalation).toMatch(/marker/);
    expect(requests.some((request) => request.label === "verify narrated claims")).toBe(false);
    const regenerations = requests.filter(isWriterCall).length - 1;
    expect(regenerations).toBe(2);
  });
});
