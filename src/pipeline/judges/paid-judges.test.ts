import { describe, expect, it } from "vitest";
import type { Draft } from "../gates/types.ts";
import { RecordingMissError } from "../model/drivers/recorded.ts";
import { MODEL_CHOICE } from "../models.ts";
import type { JudgeContext } from "./context.ts";
import { fakeJudges, judgeKind } from "./judge-replies.ts";
import { type AccuracyCheck, createPaidGates } from "./paid-judges.ts";

const context: JudgeContext = {
  models: { others: MODEL_CHOICE.scriptJudge.model },
  sourceContent: "- An ion carries a charge.",
  workedExample: null,
  concept: { term: "ion", definition: "a charged atom" },
  cell: {
    kind: "topic",
    ownSlug: "ion",
    tier: "leaf",
    familyMap: "MAP",
    topicType: "concept",
    beats: [],
    plan: null,
  },
};

const draft = (script: string): Draft => ({
  script,
  examples: ["table salt"],
  validCaseList: true,
  wordCount: script.split(/\s+/).length,
});

const check: AccuracyCheck = {
  writer: "anthropic",
  checkerModel: MODEL_CHOICE.scriptAccuracyJudge.model,
};

const futureFail = {
  gate: { gate: "upcomingTopics", pass: false, detail: "later term", evidence: ["synapse (x)"] },
  hits: ["synapse"],
  scope: "later-LESSON",
};

describe("createPaidGates", () => {
  it.each(["future", "elements"])(
    "propagates a missing short-video %s recording without requesting repairs",
    async (kind) => {
      const missing = new RecordingMissError(kind, "missing", 0);
      let available = false;
      const fake = fakeJudges((request) => {
        if (!available && judgeKind(request) === kind) throw missing;
        return {};
      });
      const paidGates = createPaidGates(fake.llm, { ...context, format: "short-video" }, () => [
        futureFail,
      ]);
      await expect(paidGates(draft("Same script."), check)).rejects.toBe(missing);
      available = true;
      const retry = await paidGates(draft("Same script."), check);
      expect(retry.checkedBy).toBe("openai");
      expect(fake.requests).toHaveLength(6);
      expect(fake.requests.slice(5).map(judgeKind)).toEqual([kind]);
    },
  );

  it("keeps the deterministic failure and an unverified element verdict when course judges are unavailable", async () => {
    const fake = fakeJudges((request) => {
      if (["future", "elements"].includes(judgeKind(request))) throw new Error("outage");
      return {};
    });
    const { gates } = await createPaidGates(fake.llm, context, () => [futureFail])(
      draft("S"),
      check,
    );
    expect(gates.filter((gate) => !gate.pass)).toMatchObject([
      {
        gate: "upcomingTopics",
        detail: expect.stringContaining("classify unfamiliar words failed: outage"),
      },
      { gate: "elements", detail: expect.stringContaining("Unable to verify instruction: outage") },
    ]);
  });

  it("runs every judge concurrently and returns the gates in a fixed order", async () => {
    let inFlight = 0;
    let peak = 0;
    const { llm } = fakeJudges();
    const tracked: typeof llm = async (request) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((resolve) => queueMicrotask(() => resolve(undefined)));
      inFlight--;
      return llm(request);
    };
    const paidGates = createPaidGates(tracked, context, () => [futureFail]);
    const { gates, checkedBy } = await paidGates(draft("An ion is a charged atom."), check);
    expect(checkedBy).toBe("openai");
    expect(gates.map((g) => g.gate)).toEqual([
      "upcomingTopics",
      "accuracy",
      "exampleFit",
      "workingMemory",
      "elements",
    ]);
    expect(gates.every((g) => g.pass)).toBe(false);
    expect(peak).toBe(5);
  });

  it("never re-judges an unchanged script", async () => {
    const fake = fakeJudges();
    const paidGates = createPaidGates(fake.llm, context, () => []);
    await paidGates(draft("Same script."), check);
    await paidGates(draft("Same script."), check);
    expect(fake.requests).toHaveLength(4);
    await paidGates(draft("Edited script."), check);
    expect(fake.requests).toHaveLength(8);
    await paidGates(draft("Edited script."), {
      ...check,
      writer: "openai",
      checkerModel: MODEL_CHOICE.scriptWriter.model,
    });
    expect(fake.requests).toHaveLength(9);
  });

  it("withholds malformed element verdicts and asks again next round", async () => {
    let elementCalls = 0;
    const fake = fakeJudges((request) => {
      if (judgeKind(request) !== "elements") return {};
      elementCalls++;
      return { elements: elementCalls <= 2 ? "not json" : undefined };
    });
    const paidGates = createPaidGates(fake.llm, context, () => []);
    await expect(paidGates(draft("S"), check)).rejects.toThrow("failed after 2 attempts");
    const second = await paidGates(draft("S"), check);
    expect(second.gates.find((g) => g.gate === "elements")?.pass).toBe(true);
  });

  it("fails a blocking judge after its own parse attempts, with no draft retry on top", async () => {
    let accuracyCalls = 0;
    const fake = fakeJudges((request) => {
      if (judgeKind(request) !== "accuracy") return {};
      accuracyCalls++;
      return { accuracy: accuracyCalls <= 2 ? "{}" : undefined };
    });
    const paidGates = createPaidGates(fake.llm, context, () => []);
    await expect(paidGates(draft("S"), check)).rejects.toThrow(/failed after 2 attempts/);
    expect(accuracyCalls).toBe(2);
  });

  it("refuses the whole check when the accuracy checker is the writer's company", async () => {
    const fake = fakeJudges();
    const paidGates = createPaidGates(fake.llm, context, () => []);
    await expect(
      paidGates(draft("S"), { writer: "anthropic", checkerModel: MODEL_CHOICE.scriptWriter.model }),
    ).rejects.toThrow(/refused to check a script written by anthropic/);
    expect(fake.requests.some((request) => request.label === "verify narrated claims")).toBe(false);
  });
});
