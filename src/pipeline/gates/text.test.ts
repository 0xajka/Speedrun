import { describe, expect, it } from "vitest";
import { paragraphsOf, phraseMatcher, splitSentences, spokenTextOnly } from "./text.ts";

describe("text helpers", () => {
  it("matches plural and y/ies forms tolerantly", () => {
    expect(phraseMatcher("lending agency").test("lending agencies")).toBe(true);
    expect(phraseMatcher("bowed instruments").test("a bowed instrument")).toBe(true);
    expect(phraseMatcher("bowed instrument").test("natural gas")).toBe(false);
  });

  it("never matches an empty name", () => {
    expect(phraseMatcher("").test("any text")).toBe(false);
  });

  it("strips the trailing marker and splits beats", () => {
    const script = "One.\n\nTwo.\n \nThree. <!-- lea-cases {} -->";
    expect(spokenTextOnly(script)).toBe("One.\n\nTwo.\n \nThree.");
    expect(paragraphsOf(script)).toEqual(["One.", "Two.", "Three."]);
  });

  it("keeps initialisms followed by lowercase inside one sentence", () => {
    expect(splitSentences("The U.S. government acts. It is big.")).toEqual([
      "The U.S. government acts.",
      "It is big.",
    ]);
    expect(splitSentences("See No. 39 today. Done.")).toEqual(["See No. 39 today.", "Done."]);
  });
});
