import { describe, expect, it } from "vitest";
import {
  checkUpcomingAliases,
  checkUpcomingTopics,
  futureConceptHitTerms,
  futureVariantHitTerms,
} from "./future-concepts.ts";

const future = [
  { conceptId: "k::potassium-ion", term: "Potassium ion" },
  { conceptId: "k::rate", term: "Rate of neural firing (RNF)" },
  { conceptId: "k::site", term: "Site" },
];

describe("checkUpcomingTopics", () => {
  it("flags a later concept by name or acronym", () => {
    const gate = checkUpcomingTopics(
      "A potassium ion and the RNF. The rate of neural firing rises.",
      future,
      [],
    );
    expect(gate.pass).toBe(false);
    expect(futureConceptHitTerms(gate)).toEqual(["Potassium ion", "Rate of neural firing (RNF)"]);
  });
  it("skips licensed terms and generic single words", () => {
    expect(
      checkUpcomingTopics("A potassium ion at the site.", future, ["Potassium ion"]).pass,
    ).toBe(true);
  });
});

describe("checkUpcomingAliases", () => {
  it("flags a head-stripped later name", () => {
    const gate = checkUpcomingAliases("Neural firing speeds up.", future, []);
    expect(futureVariantHitTerms(gate)).toEqual(["neural firing"]);
  });
  it("passes when the variant is licensed or absent", () => {
    expect(
      checkUpcomingAliases("Neural firing.", future, ["Rate of neural firing (RNF)"]).pass,
    ).toBe(true);
    expect(checkUpcomingAliases("Nothing here.", future, []).pass).toBe(true);
  });
});
