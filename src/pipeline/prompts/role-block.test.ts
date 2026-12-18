import { describe, expect, it } from "vitest";
import { roleBlock } from "./role-block.ts";

describe("instruction by position in the outline", () => {
  it("requires the definition before a member and distinguishes exhaustive lists", () => {
    const lines = roleBlock("category", "limit the claim").split("\n");
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain("category");
    expect(lines[1]).toContain("membership test");
    expect(lines[2]).toContain("one subtype");
    expect(lines[3]).toBe("Required close: limit the claim");
    expect(lines[4]).toContain("open families uncounted");
  });
  it("does not invent a demonstration for a standalone concept", () => {
    const lines = roleBlock("singleton", "correct the inference").split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("independent concept");
    expect(lines[1]).toContain("no suitable assignment");
    expect(lines[2]).toBe("Required close: correct the inference");
  });
  it("requires the selected comparison even outside the immediate family", () => {
    const lines = roleBlock("leaf", "compare mass with weight").split("\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("specific type");
    expect(lines[1]).toContain("one assigned case");
    expect(lines[2]).toBe("Required close: compare mass with weight");
    expect(lines[3]).toContain("another lesson or family");
  });
});
