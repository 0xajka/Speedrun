import { expect, it } from "vitest";
import { researchAtoms } from "./atom-research.ts";
import {
  CLAIM,
  example,
  judge,
  offline,
  PRIMARY,
  SECOND_LINK,
  SUPPORT,
  THIRD_LINK,
} from "./fixtures/atom-fixture.ts";
import { independenceProblem, repeatedPassage } from "./independence.ts";

const wire =
  "A wire measured at the local workshop expands when the room gets warmer and contracts again whenever the temperature falls to its initial value. A second team repeated this experiment using a different set of wires and recorded the results.";
it("groups syndicated copies, including a changed word and a different page introduction", () => {
  const copy = `Weekly science column. ${wire.replace("warmer", "hotter")} Read the full report.`;
  expect(repeatedPassage(copy, [wire])).toBe(true);
  expect(
    independenceProblem("A wire expands.", copy, "the room gets hotter", [wire]),
  ).toMatchObject({ relation: "duplicate" });
  expect(
    repeatedPassage(wire, [
      "A wire measured at the local workshop has a diameter of five millimetres and a mass of thirty grams per metre.",
    ]),
  ).toBe(false);
  expect(repeatedPassage("A wire expands.", ["A wire expands when heated."])).toBe(false);
});
it.each([
  ["The wire expands by 5 mm.", "The wire expands by 5 m."],
  ["The sample may lose 0.5 mg.", "The sample may lose 5 mg."],
  ["The population fell by 5%.", "The population fell by 5."],
  ["The cutoff is −4 °C.", "The cutoff is 4 °C."],
  ["The scale is 1:100.", "The scale is 1/100."],
  ["Events occurred in 1492.", "The event occurred in 1493."],
])("will not count a supporting vote with different quantities for %s", (statement, text) => {
  expect(independenceProblem(statement, text, text, [])).toMatchObject({ relation: "incomplete" });
});
it("rejects quotes which hide a restriction but keeps a full quotation with matching units", () => {
  const text = "Under pressure, the sample may lose 5 mg.";
  expect(independenceProblem(text, text, "the sample may lose 5 mg.", [])).toMatchObject({
    relation: "incomplete",
  });
  expect(independenceProblem(text, text, text, [])).toBeNull();
});
it("keeps an inspectable record when every positive vote is incomplete or copied", async () => {
  const wrong = SUPPORT.replace("1492", "1493");
  const input = example([
    { link: SECOND_LINK, text: wrong },
    { link: THIRD_LINK, text: `A reprint. ${PRIMARY}` },
  ]);
  const { deps } = offline((r) => ({
    record: {
      primary: "supports",
      reason: "Exactly stated.",
      findings: r.user
        .split(/^Passage /mu)
        .slice(2)
        .map((text, i) => ({
          passage: `p${i + 2}`,
          relation: "supports",
          reason: "The dates agree.",
          quote: text.includes(wrong) ? wrong : PRIMARY,
        })),
    },
  }));
  const run = await researchAtoms(input, deps);
  const atom = run.atoms[0];
  expect(atom).toMatchObject({
    status: "insufficient",
    primary: { quote: CLAIM.quote },
    evidence: [],
    audit: { primary: "supports" },
  });
  expect(atom?.audit?.alternatives).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        link: SECOND_LINK,
        relation: "incomplete",
        excerpt: { quote: wrong, start: 0, end: wrong.length },
      }),
      expect.objectContaining({ link: THIRD_LINK, relation: "duplicate" }),
    ]),
  );
});
it("separates a positive alternative from an unverified primary", async () => {
  const { deps } = offline((r) => ({
    record: { ...judge(r), primary: "insufficient", reason: "Does not name the year." },
  }));
  const run = await researchAtoms(example([{ link: SECOND_LINK, text: SUPPORT }]), deps);
  expect(run.atoms[0]).toMatchObject({
    evidence: [],
    status: "insufficient",
    audit: {
      primary: "insufficient",
      alternatives: [{ link: SECOND_LINK, relation: "supports", excerpt: { quote: SUPPORT } }],
    },
  });
});
