import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelRunner } from "../model/types.ts";
import { callStructured } from "./structured.ts";

const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };
const tool = { name: "submit", description: "d", input_schema: { type: "object" } };

function scripted(replies: Array<{ text: string; stopReason?: string }>) {
  const seen: ModelRequest[] = [];
  const llm: ModelRunner = async (request) => {
    seen.push(request);
    const reply = replies.shift();
    if (!reply) throw new Error("scripted: no reply queued");
    return { text: reply.text, stopReason: reply.stopReason ?? "tool_use", usage, model: "m" };
  };
  return { llm, seen };
}

const parse = (input: unknown) => {
  if (typeof input !== "object" || input === null || !("ok" in input)) throw new Error("no ok");
  return input.ok;
};

describe("callStructured", () => {
  it("sends the tool with a cached system prompt and parses the input", async () => {
    const { llm, seen } = scripted([{ text: '{"ok": 1}' }]);
    const result = await callStructured(llm, {
      system: "s",
      user: "u",
      agent: "scriptJudge",
      model: "m",
      tool,
      label: "t",
      parse,
    });
    expect(result).toBe(1);
    expect(seen[0]).toMatchObject({ cacheSystem: true, maxTokens: 2000, tool });
  });

  it("re-asks after a malformed or truncated reply", async () => {
    const { llm, seen } = scripted([
      { text: '{"ok": 1}', stopReason: "max_tokens" },
      { text: '{"ok": 2}' },
    ]);
    const result = await callStructured(llm, {
      system: "s",
      user: "u",
      agent: "scriptJudge",
      model: "m",
      tool,
      label: "t",
      parse,
    });
    expect(result).toBe(2);
    expect(seen).toHaveLength(2);
  });

  it("fails closed after the attempt budget", async () => {
    const { llm } = scripted([{ text: "{}" }, { text: "{}" }, { text: "{}" }]);
    await expect(
      callStructured(llm, {
        agent: "scriptJudge",
        system: "s",
        user: "u",
        model: "m",
        tool,
        label: "t",
        parse,
      }),
    ).rejects.toThrow("t failed after 2 attempts: no ok");
  });
});
