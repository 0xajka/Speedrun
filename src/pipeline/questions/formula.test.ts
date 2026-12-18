import { describe, expect, it } from "vitest";
import { evalFormula, fillTemplate, formulaNames, roundKey } from "./formula.ts";

describe("evalFormula", () => {
  it("computes arithmetic over named givens with the usual order", () => {
    expect(evalFormula("a + b * 2", { a: 1, b: 3 })).toBe(7);
    expect(evalFormula("(a + b) * 2", { a: 1, b: 3 })).toBe(8);
    expect(evalFormula("-a ^ 2 / 4", { a: 4 })).toBe(-4);
    expect(evalFormula("2 ^ 3 ^ 2", {})).toBe(512);
    expect(evalFormula("d / p", { d: 3, p: 12 })).toBe(0.25);
  });

  it("refuses division by zero, unknown names and stray text", () => {
    expect(() => evalFormula("a / 0", { a: 1 })).toThrow("division by zero");
    expect(() => evalFormula("a + b", { a: 1 })).toThrow("no given named b");
    expect(() => evalFormula("a + $", { a: 1 })).toThrow("cannot read");
    expect(() => evalFormula("a b", { a: 1 })).toThrow("trailing");
    expect(() => evalFormula("(a", { a: 1 })).toThrow("missing )");
    expect(() => evalFormula("a +", { a: 1 })).toThrow("ends too soon");
    expect(() => evalFormula("10 ^ 999", {})).toThrow("not a finite number");
  });

  it("lists the names in a formula and fills a stem template", () => {
    expect(formulaNames("a * b + a")).toEqual(["a", "b"]);
    expect(fillTemplate("A rate of {d} over {p} and {z}", { d: 3, p: 12 })).toBe(
      "A rate of 3 over 12 and {z}",
    );
    expect(roundKey(0.1 + 0.2)).toBe(0.3);
  });
});
