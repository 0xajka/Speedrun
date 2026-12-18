import { describe, expect, it } from "vitest";
import { matchQuote } from "./quote.ts";

const PASSAGE =
  "In October 1986, Amélie’s crew repaired a bicycle in the workshop beside the Mont-\nmartre steps. The ﬁrst  adjustment\nchanged its handling.";

describe("matchQuote", () => {
  it("preserves the original characters of a literal excerpt", () => {
    const match = matchQuote("Amélie’s crew repaired a bicycle", PASSAGE);
    expect(match).toEqual({ kind: "found", quote: "Amélie’s crew repaired a bicycle" });
  });

  it("ignores straight quote marks, joined letters, line-break hyphens and spacing", () => {
    const match = matchQuote(
      "Amélie's crew repaired a bicycle in the workshop beside the Montmartre steps. The first adjustment changed",
      PASSAGE,
    );
    expect(match.kind).toBe("found");
    if (match.kind !== "found") return;
    expect(PASSAGE.includes(match.quote)).toBe(true);
    expect(match.quote.startsWith("Amélie’s")).toBe(true);
    expect(match.quote.endsWith("changed")).toBe(true);
  });

  it("calls a quote with one word changed near, so it gets one re-copy", () => {
    expect(matchQuote("Amélie’s crew repaired a blue bicycle in the workshop", PASSAGE).kind).toBe(
      "near",
    );
  });

  it("calls an invented quote missing", () => {
    expect(matchQuote("The team built a motor in April", PASSAGE).kind).toBe("missing");
  });

  it("does not ignore case or a changed word", () => {
    expect(matchQuote("amélie’s crew repaired a bicycle", PASSAGE).kind).not.toBe("found");
    expect(matchQuote("In November 1986", PASSAGE).kind).not.toBe("found");
  });
});

it.each([
  "",
  " ",
  "\t\n",
  "\u200d",
  "\ufe0f",
  "...",
  ..."$+<=>^\u0060|~",
  "\u2800",
  "\u2800\u2800",
  " \u2800\t",
  "\u2800\u200d",
  "\u3164",
  "\u034f",
])("requires visible evidence even if the passage contains %j", (quote) => {
  expect(matchQuote(quote, `Start${quote}end`).kind).toBe("missing");
});

it.each([
  "1986",
  "Amélie",
  "Montmartre",
  "2x = 8",
  "x ≤ 5",
  "⠁",
  "⠁⠀⠃",
  "π",
  "½",
  "漢字",
  "café",
  "x < n",
  "console.log",
])("keeps the passage spelling of %j", (quote) => {
  expect(matchQuote(quote, `Evidence: ${quote}.`)).toEqual({ kind: "found", quote });
});

it("maps normalized UTF-16 offsets back through supplementary letters and format marks", () => {
  const raw = "𝒜-\n𝒷\u{E0001} c";
  expect(matchQuote("𝒜𝒷 c", `X ${raw} end`)).toEqual({ kind: "found", quote: raw });
});
