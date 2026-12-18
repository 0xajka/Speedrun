import { describe, expect, it } from "vitest";
import { overviewPacing } from "./intro-budget.ts";

describe("overviewPacing", () => {
  it("treats fewer than two members as two", () => {
    expect(overviewPacing(1)).toEqual({ aim: 90, cap: 110 });
    expect(overviewPacing(2)).toEqual({ aim: 90, cap: 110 });
  });

  it("caps narrow tiers at 150 words", () => {
    expect(overviewPacing(4)).toEqual({ aim: 130, cap: 150 });
    expect(overviewPacing(5)).toEqual({ aim: 140, cap: 150 });
  });

  it("uses the formula itself as the cap for wide tiers", () => {
    expect(overviewPacing(6)).toEqual({ aim: 150, cap: 170 });
    expect(overviewPacing(7)).toEqual({ aim: 170, cap: 190 });
  });
});
