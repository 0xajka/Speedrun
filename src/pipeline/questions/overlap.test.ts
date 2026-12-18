import { describe, expect, it } from "vitest";
import { isToolRequest, type ModelRequest } from "../model/types.ts";
import { buildTopicBank } from "./bank.ts";
import { questionScript } from "./fixtures/script.ts";
import { BRIEF, metered, NO_BROWSER, POOL, TOPIC } from "./fixtures/topic.ts";

const input = {
  brief: BRIEF,
  topic: TOPIC,
  pool: POOL,
  runCode: NO_BROWSER,
  checkChoiceOverlap: true,
};
const issue = "The names can already be in alphabetical order.";

function testsOverlap(request: ModelRequest) {
  if (!isToolRequest(request)) return false;
  const required = request.tool.input_schema.required;
  return Array.isArray(required) && required.includes("counterexample");
}

async function exercise(tries: number) {
  const reply = questionScript();
  const run = metered((request, asked) => {
    const answer = reply(request, asked);
    if (!testsOverlap(request) || typeof answer.record !== "object") return answer;
    return { record: { ...answer.record, counterexample: asked <= tries ? issue : null } };
  });
  const bank = await buildTopicBank(input, run.flat);
  return { bank, asked: run.asked };
}

describe("overlapping choices", () => {
  it("returns an ambiguous choice for repair even when the solver selected the key", async () => {
    const { bank, asked } = await exercise(1);
    expect(asked.some((r) => r.label.startsWith("question writer") && r.user.includes(issue))).toBe(
      true,
    );
    expect(bank.dropped).toEqual([]);
    expect(bank.questions.some((q) => q.draft.type === "choice")).toBe(true);
    const bare = asked.filter((r) => r.label.startsWith("question solver (no atoms"));
    expect(bare.length).toBeGreaterThan(0);
    expect(bare.some(testsOverlap)).toBe(false);
  });

  it("withholds an unresolved choice even on the last attempt", async () => {
    const { bank } = await exercise(Infinity);
    expect(bank.dropped.some((item) => item.reason.includes(issue))).toBe(true);
    expect(bank.questions.some((q) => q.draft.type === "choice")).toBe(false);
    expect(bank.giveawayRisk).toBe(0);
  });

  it("requires a counterexample verdict on new choice reviews", async () => {
    const run = metered(questionScript());
    const bank = await buildTopicBank(input, run.flat);
    expect(bank.dropped.length).toBeGreaterThan(0);
    expect(bank.questions.some((q) => q.draft.type === "choice")).toBe(false);
  });

  it("keeps an unsafe choice out even when the wording solver also sees a giveaway", async () => {
    const reply = questionScript();
    const run = metered((request, asked) => {
      const answer = reply(request, asked);
      if (typeof answer.record !== "object") return answer;
      if (testsOverlap(request)) return { record: { ...answer.record, counterexample: null } };
      if (!request.label.startsWith("question solver (no atoms")) return answer;
      return { record: { ...answer.record, basis: "wording", outsideInstruction: true } };
    });
    const bank = await buildTopicBank(input, run.flat);
    expect(bank.dropped.some((item) => item.reason.includes("outside learning"))).toBe(true);
    expect(bank.questions.some((q) => q.draft.type === "choice")).toBe(false);
  });
});
