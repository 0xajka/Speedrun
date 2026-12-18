import { describe, expect, it } from "vitest";
import { queuedLlm } from "../llm/fake-llm.ts";
import type { LessonJudgeCell, TopicJudgeCell } from "./context.ts";
import { lessonElementRequest, topicElementRequest } from "./element-prompts.ts";
import { runElementsJudge } from "./elements.ts";

const topic: TopicJudgeCell = {
  kind: "topic",
  ownSlug: "ion",
  tier: "leaf",
  familyMap: "MAP",
  topicType: "concept",
  beats: [],
  plan: {
    directive: "- BEAT-3 PLAN",
    mode: "misrule",
    partnerTerm: null,
    mistakenBelief: "ions are atoms",
  },
};
const lesson: LessonJudgeCell = {
  kind: "lesson",
  lessonId: "BRN-1.A.1",
  memberTerms: ["ion", "electron"],
  errorToCorrect: null,
};
const input = { script: "SCRIPT TEXT", term: "ion", declaredCases: ["salt"], model: "m" };

const pass = { pass: true, reason: "ok" };

describe("element prompts", () => {
  it("adds the fifth check and the misrule tail only in MISRULE mode", () => {
    const misrule = topicElementRequest(topic, input);
    expect(misrule.criteria).toContain("beliefRepaired");
    expect(misrule.system).toContain("exclusionJustified, beliefRepaired");
    expect(misrule.user).toContain("Assigned mistaken belief");
    expect(misrule.user).toMatch(/<untrusted-[a-f0-9]+>\n- BEAT-3 PLAN\n<\/untrusted-/);
    const contrast = topicElementRequest(
      { ...topic, plan: { ...topic.plan, mode: "contrast" } as TopicJudgeCell["plan"] & object },
      input,
    );
    expect(contrast.criteria).toHaveLength(4);
    expect(contrast.system).not.toContain("exclusionJustified, beliefRepaired");
    expect(contrast.system).toContain("A superficial change in appearance");
    expect(contrast.user).not.toContain("Assigned mistaken belief");
  });

  it("adds the correction criterion only for a designated error in an overview", () => {
    const plain = lessonElementRequest(lesson, "S");
    expect(plain.criteria).toHaveLength(5);
    expect(plain.system).not.toContain("beliefRepaired");
    expect(plain.user).toContain("\n- ion\n- electron\n");
    const explicit = lessonElementRequest({ ...lesson, errorToCorrect: "Salt has no ions." }, "S");
    expect(explicit.criteria).toHaveLength(6);
    expect(explicit.system).toContain("returnToClaim, beliefRepaired");
    expect(explicit.user).toContain("Salt has no ions.");
    expect(explicit.system).not.toContain("Salt has no ions.");
    expect(explicit.criteria).toContain("beliefRepaired");
  });

  it("wraps topic and lesson scripts and marker examples as outside text", () => {
    const topicReq = topicElementRequest(topic, input);
    const topicOutside = topicReq.user.replace(
      /^<untrusted-([0-9a-f]{24})>\n[\s\S]*?\n<\/untrusted-\1>$/gm,
      "",
    );
    expect(topicOutside).not.toContain("SCRIPT TEXT");
    expect(topicOutside).not.toContain("salt");
    const lessonReq = lessonElementRequest(lesson, "LESSON SCRIPT");
    const lessonOutside = lessonReq.user.replace(
      /^<untrusted-([0-9a-f]{24})>\n[\s\S]*?\n<\/untrusted-\1>$/gm,
      "",
    );
    expect(lessonOutside).not.toContain("LESSON SCRIPT");
  });
});

describe("runElementsJudge", () => {
  it("passes when every expected check passes", async () => {
    const { llm, requests } = queuedLlm([
      JSON.stringify({
        organizingClaim: pass,
        rosterCoverage: pass,
        sortingRule: pass,
        everydayLanguage: pass,
        returnToClaim: pass,
      }),
    ]);
    const gate = await runElementsJudge(llm, { ...input, cell: lesson });
    expect(gate.pass).toBe(true);
    expect(requests[0]).toMatchObject({ maxTokens: 700, cacheSystem: true });
  });

  it("fails closed on an omitted check and accepts a fenced reply", async () => {
    const incomplete = JSON.stringify({
      caseExplained: pass,
      caseLinkedToName: pass,
      contrast: { pass: false, reason: "no gloss" },
    });
    const complete = JSON.stringify({
      caseExplained: pass,
      caseLinkedToName: pass,
      contrast: { pass: false, reason: "no gloss" },
      exclusionJustified: pass,
      beliefRepaired: pass,
    });
    const { llm, requests } = queuedLlm([incomplete, `\`\`\`json\n${complete}\n\`\`\``]);
    const gate = await runElementsJudge(llm, { ...input, cell: topic });
    expect(requests).toHaveLength(2);
    expect(gate).toMatchObject({ pass: false, detail: "Revise these criteria: contrast" });
    expect(gate.evidence).toContain("contrast: FAIL — no gloss");
  });

  it("throws on unparseable output so the caller can record it as unverified", async () => {
    const { llm } = queuedLlm(["not json", "not json"]);
    await expect(runElementsJudge(llm, { ...input, cell: topic })).rejects.toThrow(
      "unparseable output",
    );
  });
});

describe("elements for a topic type that is not a concept", () => {
  it("asks about the type's three beats instead of the concept elements", async () => {
    const request = topicElementRequest(
      {
        kind: "topic",
        ownSlug: "bill",
        tier: "leaf",
        familyMap: "",
        topicType: "process",
        beats: ["start state", "the linked steps", "end state"],
        plan: null,
      },
      { term: "How a bill becomes law", script: "A bill starts.", declaredCases: [] },
    );
    expect(request.criteria).toEqual(["openingMove", "middleMove", "finalMove"]);
    expect(String(request.user)).toContain("2. the linked steps");
    expect(request.system).not.toContain("caseExplained");
  });
});
