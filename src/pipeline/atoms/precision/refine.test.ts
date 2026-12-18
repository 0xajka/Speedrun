import { describe, expect, it } from "vitest";
import { ProviderWaitingError } from "../../tools/failure.ts";
import {
  atom,
  BRIEF,
  COMPOUND,
  claim,
  FIRST,
  isRefinement,
  run,
  SECOND,
  SINGLE,
  split,
  TOPIC,
} from "./refine.test-support.ts";

describe("fine atom extraction", () => {
  it("recovers an early paraphrase from its original quote before independent review", async () => {
    const paraphrase = "The lab weighs the sample.";
    const { result, asked, calls } = await run([atom(paraphrase, SINGLE)], () => ({
      record: { refinements: [{ atom: "r1", claims: [claim(SINGLE, SINGLE)] }] },
    }));
    expect(calls).toHaveLength(3);
    expect(asked.find(isRefinement)?.user).toContain("use the source wording");
    expect(asked.find((r) => r.agent === "atomJudge")?.user).not.toContain(paraphrase);
    expect(result.atoms).toMatchObject([{ statement: SINGLE, quote: SINGLE, status: "kept" }]);
    expect(result.refused).toEqual([]);
  });

  it("rejects another paraphrase after a single repair without asking a judge", async () => {
    const { result, asked } = await run([atom("The lab weighs samples.", SINGLE)], () => ({
      record: {
        refinements: [{ atom: "r1", claims: [claim("The lab weighs objects.", SINGLE)] }],
      },
    }));
    expect(asked.filter(isRefinement)).toHaveLength(1);
    expect(asked.some((r) => r.agent === "atomJudge")).toBe(false);
    expect(result.refused).toMatchObject([{ check: "uses the quote's own terms" }]);
    expect(result.atoms).toEqual([]);
  });

  it("does not treat an invented quantity as a wording problem", async () => {
    const { result, asked } = await run([atom("The lab measures 40 kg.", SINGLE)]);
    expect(asked.filter(isRefinement)).toHaveLength(0);
    expect(result.refused).toMatchObject([{ check: "quantity and unit in the quoted evidence" }]);
  });

  it("replaces a compound with independently judged siblings and leaves simple facts alone", async () => {
    const { result, asked, calls } = await run([atom(COMPOUND), atom(SINGLE)]);
    expect(result.heldOut).toBeNull();
    expect(result.atoms.map((a) => a.statement)).toEqual([FIRST, SECOND, SINGLE]);
    expect(result.atoms.map((a) => a.quote)).toEqual([COMPOUND, COMPOUND, SINGLE]);
    expect(result.refused).toEqual([]);
    expect(result.requests).toEqual(["Loss in humid air"]);
    for (const checked of result.atoms) {
      expect(checked).toMatchObject({
        status: "kept",
        kind: "fact",
        passageId: "page",
        sourceDate: "2024-04-17",
        madeBy: "anthropic",
        checkedBy: "stand-in",
      });
    }
    expect(calls).toHaveLength(3);
    const refinement = asked.find(isRefinement);
    const judge = asked.find((r) => r.agent === "atomJudge");
    expect(refinement?.user).toContain(COMPOUND);
    expect(refinement?.user).not.toContain(SINGLE);
    expect(refinement?.user).not.toContain("Secret test.");
    const outside = refinement?.user.replace(
      /^<untrusted-([a-f0-9]{24})>\n[\s\S]*?\n<\/untrusted-\1>$/gm,
      "",
    );
    for (const value of [COMPOUND, TOPIC.name, BRIEF.goal]) {
      expect(outside).not.toContain(value);
      expect(refinement?.system).not.toContain(value);
    }
    expect(judge?.user).toContain(FIRST);
    expect(judge?.user).toContain(SECOND);
    expect(judge?.user.match(/^Atom a\d+ /gm)).toHaveLength(3);
  });

  it("clarifies a vague candidate using its own quote", async () => {
    const { result } = await run([atom("It has an important role.", SINGLE)], () => ({
      record: { refinements: [{ atom: "r1", claims: [claim(SINGLE, SINGLE)] }] },
    }));
    expect(result.atoms.map((a) => a.statement)).toEqual([SINGLE]);
  });

  it("binds out-of-order replies to their own quotes even within one passage", async () => {
    const one = "The frame bends.";
    const two = "The seal cracks.";
    const { result, asked } = await run(
      [atom(`${one} ${two}`), atom("It is important.", SINGLE)],
      () => ({
        record: {
          refinements: [
            { atom: "r2", claims: [claim(SINGLE, SINGLE), claim(one, one)] },
            { atom: "r1", claims: [claim(one, one), claim(two, two)] },
          ],
        },
      }),
    );
    expect(asked.filter(isRefinement)).toHaveLength(1);
    expect(result.atoms.map((a) => [a.statement, a.quote])).toEqual([
      [one, one],
      [two, two],
      [SINGLE, SINGLE],
    ]);
    expect(result.refused).toEqual([{ statement: one, check: expect.stringMatching(/quote/) }]);
  });

  it("charges for a bounded batch and reports overflow without teaching an unresolved parent", async () => {
    const parents = Array.from({ length: 20 }, (_, i) =>
      atom(`Item ${i} ships and item ${i} arrives.`),
    );
    const { result, asked, calls } = await run(parents, (request) => ({
      record: {
        refinements: [...request.user.matchAll(/^Atom (r\d+) /gm)].map(([, atom]) => ({
          atom,
          claims: [],
        })),
      },
    }));
    expect(calls).toHaveLength(2);
    expect(asked.filter(isRefinement)).toHaveLength(1);
    expect(asked.find(isRefinement)?.user).not.toContain("Item 19");
    expect(result.atoms).toHaveLength(0);
    expect(result.refused).toHaveLength(parents.length);
    expect(result.refused.at(-1)?.check).toContain("limit");
    expect(result.heldOut).toMatch(/no atom/i);
  });

  it.each([
    COMPOUND,
    SECOND,
    FIRST.replace("may", "will"),
    FIRST.replace("Under dry conditions, ", ""),
    FIRST.replace("5 mg", "5 kg"),
  ])(
    "never lets a judge correction reintroduce a bad claim or change siblings: %s",
    async (fixedStatement) => {
      const { result } = await run([atom(COMPOUND)], split, () => ({
        record: {
          verdicts: [
            { atom: "a1", verdict: "fix", reason: "corrected", fixedStatement },
            { atom: "a2", verdict: "keep", reason: "supported" },
          ],
        },
      }));
      expect(result.atoms.map((a) => [a.statement, a.status])).toEqual([
        [FIRST, "dropped"],
        [SECOND, "kept"],
      ]);
      expect(result.refused).toEqual([
        { statement: fixedStatement, check: expect.stringMatching(/judge/) },
      ]);
    },
  );

  it("accepts a grounded wording fix and refuses a dispute without a second exact quotation", async () => {
    const fixedStatement = "Sample A may lose 5 mg under dry conditions.";
    const { result } = await run([atom(COMPOUND)], split, () => ({
      record: {
        verdicts: [
          { atom: "a1", verdict: "fix", reason: "clearer", fixedStatement },
          {
            atom: "a2",
            verdict: "disputed",
            reason: "alleged conflict",
            conflictPassage: "p2",
            conflictQuote: "Secret test.",
          },
        ],
      },
    }));
    expect(result.atoms.map((a) => [a.statement, a.status])).toEqual([
      [fixedStatement, "fixed"],
      [SECOND, "dropped"],
    ]);
    expect(result.refused[0]?.check).toMatch(/disput/i);
  });

  it("preserves inseparable ranges, joint conditions, relations and verified notation", async () => {
    const statements = [
      "The chamber operates between 5 °C and 8 °C.",
      "If the lid is closed and the seal is intact, the valve opens.",
      "Temperature and pressure are inversely related.",
      "The ratio of mass to volume defines density.",
      "The difference between the starting and final mass is 8 mg.",
    ];
    const worked = {
      ...atom(
        "Solving 2x + 3 = 11 by subtracting 3 and then dividing by 2 gives x = 4.",
        "Solve 2x + 3 = 11. First subtract 3 from both sides: 2x = 8. Then divide both sides by 2: x = 4.",
      ),
      kind: "example" as const,
      notation: { format: "latex" as const, text: "2x + 3 = 11 \\\\ 2x = 8 \\\\ x = 4" },
    };
    const { result, asked } = await run([...statements.map((s) => atom(s)), worked]);
    expect(asked.filter(isRefinement)).toHaveLength(0);
    expect(result.atoms.map((a) => a.statement)).toEqual([...statements, worked.statement]);
    expect(result.atoms.at(-1)?.notation).toEqual({ ...worked.notation, language: null });
  });

  it("keeps good siblings when another is unsupported or still compound", async () => {
    const { result, asked } = await run([atom(COMPOUND)], () => ({
      record: {
        refinements: [
          {
            atom: "r1",
            claims: [
              claim(FIRST),
              claim(SECOND.replace("8 mg", "12 g")),
              claim(SECOND, "sample B may lose 10 mg"),
              claim(COMPOUND),
              claim("It may lose mass."),
            ],
          },
        ],
      },
    }));
    expect(result.atoms.map((a) => a.statement)).toEqual([FIRST]);
    expect(result.refused.map((f) => f.check)).toEqual([
      expect.stringMatching(/quantity|unit/i),
      expect.stringMatching(/quote/i),
      expect.stringMatching(/claim|compound/i),
      expect.stringMatching(/subject|standalone/i),
    ]);
    const judge = asked.find((r) => r.agent === "atomJudge");
    expect(judge?.user).not.toContain("12 g");
    expect(judge?.user.match(/^Atom a\d+ /gm)).toHaveLength(1);
  });

  it.each([
    ["empty", { record: { refinements: [{ atom: "r1", claims: [] }] } }, 1],
    ["declined", { stopReason: "refusal" }, 1],
    ["unknown label", { record: { refinements: [{ atom: "r2", claims: [] }] } }, 2],
    ["duplicate label", { record: { refinements: Array(2).fill({ atom: "r1", claims: [] }) } }, 2],
    ["missing label", { record: { refinements: [] } }, 2],
    [
      "overlarge split",
      { record: { refinements: [{ atom: "r1", claims: Array(100).fill(claim(FIRST)) }] } },
      2,
    ],
  ] as const)("refuses only the unresolved candidate on %s", async (_, answer, attempts) => {
    const { result, asked } = await run([atom(COMPOUND), atom(SINGLE)], () => answer);
    expect(asked.filter(isRefinement)).toHaveLength(attempts);
    expect(result.atoms.map((a) => a.statement)).toEqual([SINGLE]);
    expect(result.refused).toEqual([
      { statement: COMPOUND, check: expect.stringMatching(/refin/i) },
    ]);
  });

  it("propagates a provider wait from refinement", async () => {
    await expect(
      run([atom(COMPOUND)], () => {
        throw new ProviderWaitingError("anthropic:chat", Date.now() + 60_000, "breaker open");
      }),
    ).rejects.toBeInstanceOf(ProviderWaitingError);
  });
});
