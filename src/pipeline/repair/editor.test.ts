import { describe, expect, it } from "vitest";
import { queuedLlm } from "../llm/fake-llm.ts";
import { withStableBoundaries } from "../prompts/untrusted.ts";
import { editorUser, revisePassage } from "./editor.ts";

const input = {
  raw: 'An ion is charged.\n\n<!-- lea-cases {"examples": []} -->',
  fixes: ["Fix A", "Fix B"],
  cap: 100,
  kind: "topic" as const,
  model: "claude-opus-4-8",
  term: "ion",
};

describe("revisePassage", () => {
  it("sends the locked editor prompt with the fix list and a 1200-token topic budget", async () => {
    const { llm, requests } = queuedLlm(["```\nEdited.\n```"]);
    expect(await revisePassage(llm, input)).toBe("Edited.");
    expect(requests[0]?.system.startsWith("Revise a teaching narration")).toBe(true);
    expect(requests[0]).toMatchObject({ maxTokens: 1200, cacheSystem: true });
    expect(withStableBoundaries(requests[0]?.user ?? "")).toBe(
      withStableBoundaries(editorUser(input.raw, input.fixes, 100)),
    );
    expect(requests[0]?.user).toContain("\n- Fix A\n- Fix B\n");
  });

  it("gives intros a 3000-token budget", async () => {
    const { llm, requests } = queuedLlm(["Edited."]);
    await revisePassage(llm, { ...input, kind: "lesson" });
    expect(requests[0]?.maxTokens).toBe(3000);
  });

  it("refuses a truncated edit", async () => {
    const { llm } = queuedLlm([{ text: "Half", stopReason: "max_tokens" }]);
    await expect(revisePassage(llm, input)).rejects.toThrow("truncated at max_tokens");
  });

  it("runs length follow-up passes while Tier 1 says the script is too long, up to four", async () => {
    const { llm, requests } = queuedLlm(["v1", "v2", "v3", "v4", "v5"]);
    const result = await revisePassage(llm, {
      ...input,
      tier1Check: () => ({ fixDirective: "cut words", wordCount: 170, ceiling: 150 }),
    });
    expect(result).toBe("v4");
    expect(requests).toHaveLength(4);
    expect(requests[1]?.user).toContain(
      "Counted 170 words. Remove at least 20 to meet the limit of 150.",
    );
    expect(requests[1]?.user).toMatch(/<untrusted-[a-f0-9]+>\nv1\n<\/untrusted-/);
  });

  it("stops the follow-ups once the script fits", async () => {
    const { llm, requests } = queuedLlm(["v1"]);
    await revisePassage(llm, {
      ...input,
      tier1Check: () => ({ fixDirective: "x", wordCount: 90, ceiling: 150 }),
    });
    expect(requests).toHaveLength(1);
  });
});
