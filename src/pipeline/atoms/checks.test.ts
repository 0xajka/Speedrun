import { describe, expect, it } from "vitest";
import { refusedBy, sentenceCount } from "./checks.ts";

describe("sentenceCount", () => {
  it("counts sentences without splitting on short abbreviations", () => {
    expect(sentenceCount("Columbus reached the Bahamas in 1492.")).toBe(1);
    expect(sentenceCount("The U.S. Constitution was signed in 1787.")).toBe(1);
    expect(sentenceCount("St. Augustine was founded in 1565.")).toBe(1);
    expect(sentenceCount("Columbus sailed in 1492. He reached the Bahamas.")).toBe(2);
    expect(sentenceCount("Maize travelled east. Horses travelled west.")).toBe(2);
  });
});

describe("refusedBy", () => {
  it("names the first statement check that refuses", () => {
    expect(refusedBy("Smallpox killed many people.")).toBeNull();
    expect(refusedBy("See example.com for the answer.")).toBe("no web address");
  });
});
