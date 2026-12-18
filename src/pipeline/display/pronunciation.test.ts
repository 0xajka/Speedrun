import { describe, expect, it } from "vitest";
import { type LexiconEntry, lexiconDigest } from "./pronunciation.ts";

const sql: LexiconEntry = {
  text: "SQL",
  say: "S Q L",
  form: "spell",
  source: "owner",
  caseSensitive: true,
};
const display = "Write SQL queries.";
const spoken = "Write S Q L queries.";

describe("lexiconDigest", () => {
  it("keeps literal, whole-word pronunciations that appear only in the spoken text", () => {
    const term: LexiconEntry = { ...sql, text: "C++", caseSensitive: false };
    const unrelated = lexiconDigest([], "Use c++ today.", "An example.");
    const digest = lexiconDigest([term], "Use c++ today.", "An example.");
    expect(digest).not.toBe(unrelated);
    expect(digest).toBe(lexiconDigest([term], "Use c++ today."));
    expect(lexiconDigest([term], "Use C++17 today.", "An example.")).toBe(unrelated);
    expect(lexiconDigest([{ ...term, caseSensitive: true }], "Use c++ today.")).toBe(unrelated);
  });

  it("keeps a spell entry that only the display text contains", () => {
    expect(lexiconDigest([sql], spoken, display)).not.toBe(lexiconDigest([], spoken, display));
    expect(lexiconDigest([sql], spoken)).toBe(lexiconDigest([], spoken));
  });

  it("changes when caseSensitive changes", () => {
    const loose = { ...sql, caseSensitive: false };
    expect(lexiconDigest([loose], spoken, display)).not.toBe(lexiconDigest([sql], spoken, display));
  });

  it("changes when what an entry says changes and ignores an entry the text never uses", () => {
    const other: LexiconEntry = { ...sql, text: "NoSQL", say: "no S Q L" };
    const base = lexiconDigest([sql, other], spoken, display);
    expect(lexiconDigest([sql, { ...other, say: "known S Q L" }], spoken, display)).toBe(base);
    expect(lexiconDigest([{ ...sql, say: "sequel" }, other], spoken, display)).not.toBe(base);
  });
});
