import { describe, expect, it } from "vitest";
import { queuedLlm } from "../llm/fake-llm.ts";
import {
  futureJudgeFailedGate,
  futureTermUser,
  judgeFutureScan,
  parseFutureRuling,
} from "./future-term.ts";

const scan = {
  gate: {
    gate: "upcomingTopics",
    pass: false,
    detail: "1 later concept named",
    evidence: ["synapse (LESSON 3)"],
  },
  hits: ["synapse"],
  scope: "later-LESSON",
};

describe("classify unfamiliar words", () => {
  it("sends the wrapped script and the flagged terms", () => {
    const user = futureTermUser("S", ["a", "b"]);
    expect(user).toMatch(
      /^SCRIPT:\nThe text between <untrusted-([0-9a-f]{24})> and <\/untrusted-\1>/,
    );
    expect(user).toMatch(/<untrusted-[0-9a-f]{24}>\nS\n<\/untrusted-[0-9a-f]{24}>/);
    expect(user).toContain("\n- a\n- b\n");
  });

  it("blocks publication when a detected term lacks a verdict", () => {
    expect(() => parseFutureRuling('{"verdicts": []}', ["synapse"])).toThrow("once on every hit");
  });

  it("passes the gate when every hit is general vocabulary", async () => {
    const { llm, requests } = queuedLlm([
      '{"verdicts": [{"term": "Synapse", "acceptable": true, "reason": "plain word"}]}',
    ]);
    expect(await judgeFutureScan(llm, scan, "S", "m")).toEqual({
      gate: "upcomingTopics",
      pass: true,
      detail: "Ordinary usage confirmed for 1 terms (later-LESSON).",
      evidence: ["Synapse: plain word"],
    });
    expect(requests[0]).toMatchObject({ maxTokens: 800, cacheSystem: true });
  });

  it("keeps the fail with the upheld terms", async () => {
    const { llm } = queuedLlm([
      '{"verdicts": [{"term": "synapse", "acceptable": false, "reason": "specialized"}]}',
    ]);
    const gate = await judgeFutureScan(llm, scan, "S", "m");
    expect(gate.pass).toBe(false);
    expect(gate.detail).toBe("1 later concept named. Requires instruction: synapse");
    expect(gate.evidence).toEqual(["synapse: specialized"]);
  });

  it("skips the call for a passing scan and keeps the fail when the judge breaks", async () => {
    const idle = queuedLlm([]);
    const clean = { ...scan, gate: { ...scan.gate, pass: true } };
    expect(await judgeFutureScan(idle.llm, clean, "S", "m")).toBe(clean.gate);
    expect(idle.requests).toHaveLength(0);
    const broken = queuedLlm(["garbage", "garbage"]);
    await expect(judgeFutureScan(broken.llm, scan, "S", "m")).rejects.toThrow("unparseable");
    const gate = futureJudgeFailedGate(scan, new Error("down"));
    expect(gate.pass).toBe(false);
    expect(gate.detail).toContain("classify unfamiliar words failed");
  });
});
