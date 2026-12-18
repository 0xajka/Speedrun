import { describe, expect, it } from "vitest";
import { JudgeMemo, judgeKey } from "./judge-memo.ts";

const gate = { gate: "accuracy", pass: true, detail: "ok", evidence: [] };
const key = { judge: "accuracy", model: "m", script: "S", sourceContent: "SRC" };

describe("JudgeMemo", () => {
  it("keys on judge, model, script and source content", () => {
    expect(judgeKey(key)).toBe(judgeKey({ ...key }));
    expect(judgeKey(key)).not.toBe(judgeKey({ ...key, script: "S2" }));
    expect(judgeKey(key)).not.toBe(judgeKey({ ...key, judge: "elements" }));
    expect(judgeKey(key)).not.toBe(judgeKey({ ...key, sourceContent: null }));
  });

  it("runs an unchanged script's judge once", async () => {
    const memo = new JudgeMemo();
    let calls = 0;
    const judge = async () => {
      calls++;
      return gate;
    };
    await memo.run(key, judge);
    await memo.run(key, judge);
    expect(calls).toBe(1);
    expect(memo.hits).toBe(1);
  });

  it("forgets a failed judge so the next round asks again", async () => {
    const memo = new JudgeMemo();
    await expect(memo.run(key, async () => Promise.reject(new Error("down")))).rejects.toThrow();
    await expect(memo.run(key, async () => gate)).resolves.toBe(gate);
  });
});
