import { expect, it } from "vitest";
import { dependencies, supportFor } from "./support.ts";

const page = (domain: string, tier: number) => ({ link: `https://${domain}/reading`, tier });
const primary = page("press.ac.uk", 1);
const claim = {
  id: "first",
  kind: "definition" as const,
  primary,
  evidence: [page("school.org", 2), page("data.net", 3), page("manual.edu", 3)],
};

it("distinguishes losing the anchor, losing sufficient evidence and retaining the original claim", () => {
  const baseline = dependencies([claim], 3, []);
  expect(baseline).toMatchObject({
    admitted: 1,
    supported: 1,
    survivesAnySingleLoss: 1,
    atoms: [{ removalsToFail: 2, action: "retain" }],
  });
  expect(dependencies([claim], 3, ["PRESS.ac.uk", "press.ac.uk"])).toMatchObject({
    omitted: ["press.ac.uk"],
    supported: 1,
    atoms: [{ needsPrimary: true, action: "replace-primary", removalsToFail: 1 }],
  });
  expect(dependencies([claim], 3, ["school.org", "data.net"])).toMatchObject({
    supported: 0,
    atoms: [{ needsPrimary: false, action: "research", removalsToFail: 0 }],
  });
  expect(dependencies([claim], 2, ["press.ac.uk", "school.org"])).toMatchObject({
    supported: 0,
    atoms: [
      {
        needsPrimary: true,
        action: "research",
        strong: [],
        publishers: ["data.net", "manual.edu"],
      },
    ],
  });
});

it("finds a lone strong publisher even with several other pages and related subdomains", () => {
  const evidence = [
    page("books.press.ac.uk", 2),
    page("school.org", 3),
    page("data.net", 3),
    page("manual.edu", 3),
    page("other.net", 4),
  ];
  const report = dependencies([{ ...claim, evidence }], 3, []);
  expect(report.publishers[0]).toEqual({
    domain: "press.ac.uk",
    primaryFor: ["first"],
    citedBy: ["first"],
    losesSupport: ["first"],
  });
  expect(report.atoms[0]?.publishers).toHaveLength(4);
  expect(report.atoms[0]?.removalsToFail).toBe(1);
  expect(report.survivesAnySingleLoss).toBe(0);
  expect(
    dependencies([{ ...claim, evidence, kind: "example" }], 3, []).atoms[0]?.publishers,
  ).toHaveLength(5);
});

function failuresAfterRemoval(tiers: readonly number[], minimum: number) {
  const failures: number[] = [];
  for (let mask = 0; mask < 2 ** tiers.length; mask++) {
    const kept = tiers.filter((_, i) => !(mask & (2 ** i)));
    const passes = kept.filter((t) => t <= 3).length >= minimum && kept.some((t) => t <= 2);
    if (!passes) failures.push(tiers.length - kept.length);
  }
  return Math.min(...failures);
}

it("matches exhaustive removals for every five-publisher tier assignment", () => {
  for (let code = 0; code < 4 ** 5; code++) {
    const tiers = Array.from({ length: 5 }, (_, i) => 1 + (Math.floor(code / 4 ** i) % 4));
    const sources = tiers.map((tier, i) => page(`school${i}.org`, tier));
    const minimum = 3;
    const actual = supportFor("definition", sources, minimum);
    if (actual.removalsToFail !== failuresAfterRemoval(tiers, minimum))
      throw new Error(`Wrong threshold for ${tiers.join(",")}`);
    if (!actual.sufficient) continue;
    const origin = sources[0];
    if (!origin) throw new Error("Missing primary");
    const result = dependencies(
      [{ ...claim, primary: origin, evidence: sources.slice(1) }],
      minimum,
      [],
    );
    for (let i = 0; i < 5; i++) {
      const kept = tiers.filter((t, n) => i !== n && t <= 3);
      const expected = kept.length < minimum || kept.every((t) => t > 2);
      const row = result.publishers.find((p) => p.domain === `school${i}.org`);
      if (Boolean(row?.losesSupport.length) !== expected)
        throw new Error(`Wrong loss after removing ${i} from ${tiers.join(",")}`);
    }
  }
});

it("rejects impossible baselines, repeated claims and unknown exclusions", () => {
  expect(() => dependencies([claim], 5, [])).toThrow(/inadequate/);
  expect(() => dependencies([claim, claim], 3, [])).toThrow(/repeated/);
  expect(() => dependencies([claim], 3, ["absent.org"])).toThrow(/no admitted/);
  expect(() => supportFor("definition", [primary], 1)).toThrow(/minimum/);
  expect(
    supportFor("definition", [primary, page("out.org", 0), page("other.org", 1.5)], 2).sufficient,
  ).toBe(false);
});
