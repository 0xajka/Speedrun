import { describe, expect, it } from "vitest";
import { wrapUntrusted } from "../prompts/untrusted.ts";
import { requestKey } from "./request-key.ts";
import type { ModelRequest, ToolRequest } from "./types.ts";

const base: ModelRequest = {
  agent: "scriptWriter",
  model: "writer",
  system: "You write scripts.",
  user: "Write one.",
  maxTokens: 100,
  label: "cell-1 generate",
};

const tool: ToolRequest = {
  ...base,
  tool: {
    name: "submit",
    description: "d",
    input_schema: { type: "object", properties: { a: { type: "string" } } },
  },
};

describe("requestKey", () => {
  it("keys two wraps of the same outside text alike, whatever their random boundaries", () => {
    const ask = (text: string): ModelRequest => ({ ...base, user: wrapUntrusted("passage", text) });
    const first = ask("Plants make sugar.");
    const second = ask("Plants make sugar.");
    expect(first.user).not.toBe(second.user);
    expect(requestKey(first)).toBe(requestKey(second));
    expect(requestKey(ask("Plants make salt."))).not.toBe(requestKey(first));
  });

  it("distinguishes literal example identifiers inside a lesson across recordings", () => {
    const ask = (id: string) =>
      requestKey({
        ...base,
        user: wrapUntrusted("lesson-text", `The example identifier is untrusted-${id}.`),
      });
    expect(ask("a".repeat(24))).not.toBe(ask("b".repeat(24)));
    expect(ask("b".repeat(24))).toBe(ask("b".repeat(24)));
  });

  it("is a sha256 hex digest that ignores label, signal and caching", () => {
    const key = requestKey(base);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(
      requestKey({
        ...base,
        label: "other",
        cacheSystem: true,
        signal: new AbortController().signal,
      }),
    ).toBe(key);
  });

  it("changes when anything the model sees changes", () => {
    const variants: ModelRequest[] = [
      { ...base, model: "judge" },
      { ...base, system: "You judge scripts." },
      { ...base, user: "Write two." },
      { ...base, maxTokens: 200 },
      { ...base, thinking: { effort: "high" } },
      tool,
      { ...base, images: [{ mediaType: "image/png", data: new Uint8Array([1, 2, 3]) }] },
      { ...base, images: [{ mediaType: "image/png", data: new Uint8Array([1, 2, 4]) }] },
    ];
    const keys = new Set([base, ...variants].map(requestKey));
    expect(keys.size).toBe(variants.length + 1);
  });

  it("does not depend on the key order inside a tool schema", () => {
    const reordered: ToolRequest = {
      ...base,
      tool: {
        input_schema: { properties: { a: { type: "string" } }, type: "object" },
        description: "d",
        name: "submit",
      },
    };
    expect(requestKey(reordered)).toBe(requestKey(tool));
  });
});
