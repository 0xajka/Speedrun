import { describe, expect, it } from "vitest";
import {
  compactLabel,
  labelAlternatives,
  lookupForms,
  norm,
  scanVariants,
  spokenName,
  writtenHeadName,
} from "./term-variants.ts";

describe("lookupForms", () => {
  it("adds the parenthesis-free form and each parenthetical", () => {
    expect(lookupForms("Warming (heating)")).toEqual(["Warming (heating)", "Warming", "heating"]);
  });

  it("drops variants shorter than three characters", () => {
    expect(lookupForms("Gross product (GP)")).toEqual(["Gross product (GP)", "Gross product"]);
    expect(lookupForms("Ion (X)")).toEqual(["Ion (X)", "Ion"]);
  });

  it("adds an acronym parenthetical", () => {
    expect(lookupForms("Beats per minute (BPM)")).toEqual([
      "Beats per minute (BPM)",
      "Beats per minute",
      "BPM",
    ]);
  });
});

describe("norm", () => {
  it("lowercases, turns dashes into spaces and strips punctuation", () => {
    expect(norm("  Step-by-Step, tuning!  ")).toBe("step by step tuning");
    expect(norm("Slash-and-burn, it's  fine!")).toBe("slash and burn its fine");
  });
});

describe("labelAlternatives", () => {
  it("expands a slashed word into each alternative", () => {
    expect(labelAlternatives("Silent/quiet practice pad")).toEqual([
      "Silent practice pad",
      "quiet practice pad",
    ]);
  });

  it("splits whole names around a spaced slash", () => {
    expect(labelAlternatives("Power grid / electrical network")).toEqual([
      "Power grid",
      "electrical network",
    ]);
  });

  it("strips parentheticals", () => {
    expect(labelAlternatives("Bowing (arco) technique")).toEqual(["Bowing technique"]);
  });
});

describe("spokenName", () => {
  it("speaks the first slash alternative with the shared tail", () => {
    expect(spokenName("Silent/quiet practice pad")).toEqual({
      primary: "Silent practice pad",
      others: ["quiet practice pad"],
    });
  });

  it("keeps the head and tail around a parenthetical", () => {
    expect(spokenName("Elastic (stretchable) band")).toEqual({
      primary: "Elastic band",
      others: ["stretchable band"],
    });
  });

  it("returns a plain term unchanged", () => {
    expect(spokenName("ion")).toEqual({ primary: "ion", others: [] });
  });
});

describe("writtenHeadName", () => {
  it("takes the part before any slash, without parentheticals", () => {
    expect(writtenHeadName("Silent/quiet (x) map")).toBe("Silent");
    expect(writtenHeadName("Elastic (stretchable) band")).toBe("Elastic band");
    expect(writtenHeadName("Silent/quiet practice pad (SPP)")).toBe("Silent");
  });
});

describe("scanVariants", () => {
  it("keeps the parenthesis-free form, acronyms and short aliases", () => {
    expect(scanVariants("Rate of heat loss (RHL)")).toEqual(["Rate of heat loss", "RHL"]);
  });

  it("drops aliases longer than four words", () => {
    expect(scanVariants("Map (a very long spoken alias here)")).toEqual(["Map"]);
  });
});

describe("compactLabel", () => {
  it("strips the rate-of head when two words remain", () => {
    expect(compactLabel("Rate of heat loss (RHL)")).toBe("heat loss");
    expect(compactLabel("Rate of change")).toBeNull();
  });
});
