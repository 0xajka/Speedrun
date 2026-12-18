import { describe, expect, it } from "vitest";
import type { ModelRequest, ModelRunner } from "../model/types.ts";
import { writeDraft } from "./writer.ts";

const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

function scripted(replies: Array<{ text: string; stopReason: string }>) {
  const seen: ModelRequest[] = [];
  const llm: ModelRunner = async (request) => {
    seen.push(request);
    const reply = replies.shift();
    if (!reply) throw new Error("scripted: no reply queued");
    return { ...reply, usage, model: request.model };
  };
  return { llm, seen };
}

const request = {
  agent: "scriptWriter" as const,
  system: "S",
  user: "U",
  model: "claude-opus-4-8",
  label: "t",
};

describe("writeDraft", () => {
  it("writes with adaptive thinking at high effort, 16k tokens, cached system", async () => {
    const { llm, seen } = scripted([{ text: "  draft  ", stopReason: "end_turn" }]);
    expect(await writeDraft(llm, request)).toBe("draft");
    expect(seen[0]).toMatchObject({
      maxTokens: 16000,
      thinking: { effort: "high" },
      cacheSystem: true,
    });
  });

  it("drops to medium effort once when thinking eats the whole budget", async () => {
    const { llm, seen } = scripted([
      { text: "", stopReason: "max_tokens" },
      { text: "draft", stopReason: "end_turn" },
    ]);
    expect(await writeDraft(llm, request)).toBe("draft");
    expect(seen[1]?.thinking).toEqual({ effort: "medium" });
  });

  it("fails loudly on an empty response", async () => {
    const { llm } = scripted([
      { text: "", stopReason: "max_tokens" },
      { text: "", stopReason: "max_tokens" },
    ]);
    await expect(writeDraft(llm, request)).rejects.toThrow("truncated at max_tokens");
  });
});
