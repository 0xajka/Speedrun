import { describe, expect, it } from "vitest";
import { companyOf, provenanceFor, routeToClaude } from "./checker.ts";

describe("routeToClaude", () => {
  it("keeps a Claude model as asked", () => {
    expect(routeToClaude("claude-opus-4-8", "claude-opus-5-5")).toEqual({
      model: "claude-opus-4-8",
      standsInFor: null,
    });
  });

  it("reads pricing's gateway ids for Claude", () => {
    expect(routeToClaude("anthropic/claude-sonnet-5.5", "claude-opus-5-5")).toEqual({
      model: "claude-sonnet-5-5",
      standsInFor: null,
    });
  });

  it("stands a Claude model in for another company's checker", () => {
    expect(routeToClaude("openai/gpt-6.2-astra", "claude-opus-5-5")).toEqual({
      model: "claude-opus-5-5",
      standsInFor: "openai/gpt-6.2-astra",
    });
    expect(routeToClaude("mistral/mistral-large-3", "claude-opus-5-5").standsInFor).toBe(
      "mistral/mistral-large-3",
    );
  });
});

describe("provenanceFor", () => {
  it("marks the checker's company on the gateway and a stand-in on every other driver", () => {
    expect(provenanceFor("gateway", "claude-opus-4-8", "openai/gpt-6.2-astra")).toEqual({
      madeBy: "anthropic",
      checkedBy: "openai",
      checkerModel: "openai/gpt-6.2-astra",
    });
    for (const driver of ["subscription-dev", "recorded", "byo"] as const) {
      expect(provenanceFor(driver, "anthropic/claude-opus-5.5", "openai/gpt-6.2-astra")).toEqual({
        madeBy: "anthropic",
        checkedBy: "stand-in",
        checkerModel: "openai/gpt-6.2-astra",
      });
    }
  });

  it.each(["subscription-dev", "recorded", "gateway"] as const)(
    "refuses a checker from the writer's own company on %s",
    (driver) => {
      expect(() => provenanceFor(driver, "claude-opus-4-8", "claude-opus-4-8")).toThrow(
        /the checker must be another company/,
      );
      expect(() => provenanceFor(driver, "claude-opus-4-8", "anthropic/claude-sonnet-5.5")).toThrow(
        /the checker must be another company/,
      );
    },
  );

  it("refuses a model whose company it cannot name", () => {
    expect(() => provenanceFor("recorded", "claude-opus-4-8", "judge-model")).toThrow(
      /belongs to no company/,
    );
  });
});

describe("companyOf", () => {
  it("names the company of a direct or gateway model id", () => {
    expect(companyOf("claude-opus-4-8")).toBe("anthropic");
    expect(companyOf("anthropic/claude-fable-5.2")).toBe("anthropic");
    expect(companyOf("openai/gpt-6.2-astra")).toBe("openai");
    expect(companyOf("gpt-6.2-astra")).toBe("openai");
    expect(companyOf("mistral/mistral-large-3")).toBe("mistral");
    expect(companyOf("judge-model")).toBeNull();
  });
});
