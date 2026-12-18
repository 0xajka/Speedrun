import { describe, expect, it } from "vitest";
import { checkNotation, NOTATION_CHECKS } from "./notation.ts";

const latex = (text: string) => ({ format: "latex" as const, text });

const TWO_STEP =
  "To solve 2x + 3 = 11, subtract 3 from both sides to get 2x = 8. Then divide both sides by 2, so x = 4.";

describe("notation on atoms", () => {
  it("keeps a worked calculation copied from its passage whose every line recomputes", () => {
    const result = checkNotation(latex("2x + 3 = 11 \\\\ 2x = 8 \\\\ x = 4"), TWO_STEP);
    expect(result).toEqual({
      kind: "pass",
      notation: { format: "latex", text: "2x + 3 = 11 \\\\ 2x = 8 \\\\ x = 4", language: null },
    });
  });

  it("refuses a worked calculation whose source misprinted a line", () => {
    const misprint = "Solve 4x − 5 = 11. Add 5 to both sides: 4x = 16. Divide by 4: x = 5.";
    const result = checkNotation(latex("4x - 5 = 11\n4x = 16\nx = 5"), misprint);
    expect(result).toMatchObject({ kind: "refuse", check: NOTATION_CHECKS.recomputes });
  });

  it("refuses a numeric line that does not add up", () => {
    const passage = "Check the answer: 2(4) + 3 = 8 + 3 = 12.";
    expect(checkNotation(latex("2(4) + 3 = 8 + 3 = 12"), passage)).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.recomputes,
      detail: "line 1 does not compute: 8 + 3 = 12",
    });
  });

  it("refuses notation the passage does not show, even when it is right", () => {
    expect(
      checkNotation(latex("2x + 3 = 11 \\\\ x = 4"), "Solve 2x + 3 = 11 for x."),
    ).toMatchObject({ kind: "refuse", check: NOTATION_CHECKS.copied });
  });

  it("matches LaTeX against the passage's own symbols, fractions and minus signs", () => {
    const slope =
      "The slope is m = (y₂ − y₁)/(x₂ − x₁). Through (1, 3) and (3, 7), m = (7 − 3)/(3 − 1) = 4/2 = 2.";
    expect(checkNotation(latex("m = \\frac{y_2 - y_1}{x_2 - x_1}"), slope).kind).toBe("pass");
    expect(checkNotation(latex("m = \\frac{7 - 3}{3 - 1} = \\frac{4}{2} = 2"), slope).kind).toBe(
      "pass",
    );
    expect(checkNotation(latex("x \\times 4 = 12"), "so x × 4 = 12 here").kind).toBe("pass");
  });

  it("recomputes expansions, literal equations, inequalities and rounded answers", () => {
    const brackets = "3(x − 2) = 12 becomes 3x − 6 = 12, so 3x = 18 and x = 6.";
    expect(
      checkNotation(latex("3(x - 2) = 12 \\\\ 3x - 6 = 12 \\\\ 3x = 18 \\\\ x = 6"), brackets).kind,
    ).toBe("pass");
    const literal = "From 2x + y = 7, subtract 2x to get y = 7 − 2x.";
    expect(checkNotation(latex("2x + y = 7 \\\\ y = 7 - 2x"), literal).kind).toBe("pass");
    const area = "To solve A = 2lw for w, divide both sides by 2l: w = A/(2l).";
    expect(checkNotation(latex("A = 2lw \\\\ w = \\frac{A}{2l}"), area).kind).toBe("pass");
    expect(checkNotation(latex("A = 2lw \\\\ w = \\frac{A}{l}"), "A = 2lw so w = A/l").kind).toBe(
      "refuse",
    );
    const inequality = "Solve −2x < 6: dividing by −2 flips the sign, so x > −3.";
    expect(checkNotation(latex("-2x < 6 \\\\ x > -3"), inequality).kind).toBe("pass");
    const rounded = "3x = 7, so x = 7/3 ≈ 2.33.";
    expect(checkNotation(latex("3x = 7 \\\\ x = \\frac{7}{3} \\approx 2.33"), rounded).kind).toBe(
      "pass",
    );
    expect(checkNotation(latex("3x = 7 \\\\ x = 2.4"), "3x = 7, so x = 2.4.").kind).toBe("refuse");
  });

  it("carries an aligned continuation line onto the line above", () => {
    const passage = "2(4) + 3 = 8 + 3 = 11, which checks.";
    expect(checkNotation(latex("2(4) + 3 &= 8 + 3 \\\\ &= 11"), passage).kind).toBe("pass");
  });

  it("leaves a lone formula code cannot evaluate, and evaluates nothing but arithmetic", () => {
    expect(checkNotation(latex("y = mx + b"), "In slope-intercept form, y = mx + b.").kind).toBe(
      "pass",
    );
    const planted = "Steps: f(x) = 2 then x = 1";
    expect(checkNotation(latex("f(x) = 2 \\\\ x = 1"), planted)).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.recomputes,
      detail: "line 1 is not maths code can read",
    });
  });

  it("refuses LaTeX with a command it does not know", () => {
    expect(checkNotation(latex("\\int x \\, dx"), "the integral of x")).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.readable,
    });
  });

  it("keeps code as the source wrote it and needs its language", () => {
    const passage = 'Write it like this:\n<p class="lead">Hello</p>\nand save the file.';
    expect(
      checkNotation(
        { format: "code", text: '<p class="lead">Hello</p>', language: "html" },
        passage,
      ),
    ).toEqual({
      kind: "pass",
      notation: { format: "code", text: '<p class="lead">Hello</p>', language: "html" },
    });
    expect(checkNotation({ format: "code", text: "<p>Hello</p>" }, passage)).toMatchObject({
      check: NOTATION_CHECKS.language,
    });
    expect(
      checkNotation({ format: "code", text: "<p>Hi</p>", language: "html" }, passage),
    ).toMatchObject({ check: NOTATION_CHECKS.copied });
  });
});

it.each(["-2x < 6\nx < -3", "-2x < 6\nx >= -3", "x = 2\nx > 2", "x < x"])(
  "refuses a changed relation in %s",
  (text) => {
    expect(checkNotation(latex(text), text)).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.recomputes,
    });
  },
);
it("never cites part of a longer number as the copied answer", () => {
  for (const source of ["The solution is x = 40.", "The solution is x = 4.75."]) {
    expect(checkNotation(latex("x = 4"), source)).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.copied,
    });
  }
});

it("checks the units inside a LaTeX text command against the passage", () => {
  expect(checkNotation(latex("x=4\\text{ kilograms}"), "x=4 metres.")).toMatchObject({
    kind: "refuse",
    check: NOTATION_CHECKS.copied,
  });
  expect(checkNotation(latex("x=4\\text{ metres}"), "x=4 metres.").kind).toBe("pass");
});

describe("the numeric tokens in copied notation", () => {
  it.each([
    ["Subtract 3: 2x = 8.", "2x=8"],
    ["Step 12, 2x = 8.", "2x=8"],
    ["Item 3. 2x = 8.", "2x=8"],
    ["Problem 10 — 12x = 48.", "12x=48"],
    ["The answer is x = 4.", "x=4"],
    ["Question 4: 0.5x = 2.5.", "0.5x=2.5"],
    ["Compute x = .75.", "x=.75"],
    ["Example 3: x = 1,000.", "x=1000"],
    ["Here x ≠ 0.", "x \\neq 0"],
    ["Let x ≠ 2.", "x \\ne 2"],
    ["x ≤ 4, then x ≤ 4.", "x \\le 4"],
    ["The ratio is x/3 = 4.", "\\frac{x}{3}=4"],
    [
      "Solve 2x+3=11. Subtract 3: 2x=8. Divide by 2: x=4.",
      "\\begin{aligned}2x+3 &=11 \\\\ 2x &=8 \\\\ x &=4\\end{aligned}",
    ],
  ])("accepts %s as the source of %s", (source, notation) => {
    expect(checkNotation(latex(notation), source).kind).toBe("pass");
  });

  it.each([
    ["x=40", "x=4"],
    ["x=4.75", "x=4"],
    ["175x=3", "75x=3"],
    ["4.75x=3", "75x=3"],
    [".75x=3", "75x=3"],
    ["x=14", "x=1"],
    ["x=1,000", "x=1"],
    ["x=1.2e10", "x=1.2"],
    ["x=3 2", "x=32"],
    ["x=3: 2", "x=32"],
    ["x=3, 2", "x=32"],
    ["x=4 metres", "x=4\\text{ kilograms}"],
  ])("refuses %s as the source of %s", (source, notation) => {
    expect(checkNotation(latex(notation), source)).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.copied,
    });
  });

  it("reaches recomputation for a copied but misprinted solution", () => {
    expect(
      checkNotation(latex("4x-5=11\n4x=16\nx=5"), "Solve 4x-5=11. Add 5: 4x=16. Divide by 4: x=5."),
    ).toMatchObject({
      kind: "refuse",
      check: NOTATION_CHECKS.recomputes,
    });
  });
});
