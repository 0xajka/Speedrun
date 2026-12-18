import { describe, expect, it } from "vitest";
import { parseDraft } from "./parse-draft.ts";

describe("parseDraft", () => {
  it("strips the trailing case metadata and reads its examples", () => {
    const draft = parseDraft(
      'A neuron is a cell.\n\nIt fires.\n<!-- lea-cases {"examples": ["a motor neuron"]} -->',
    );
    expect(draft).toEqual({
      script: "A neuron is a cell.\n\nIt fires.",
      examples: ["a motor neuron"],
      validCaseList: true,
      wordCount: 7,
    });
  });

  it("only trusts the designated case list and preserves the spoken text", () => {
    const body = "Water flows downhill.";
    const current = parseDraft(`${body}\n<!-- lea-cases {"examples":["a stream"]} -->`);
    const unrelated = parseDraft(`${body}\n<!-- editorial {"examples":["a stream"]} -->`);
    expect(unrelated.validCaseList).toBe(false);
    expect(unrelated.examples).toEqual([]);
    expect(current).toEqual({
      script: body,
      wordCount: 3,
      validCaseList: true,
      examples: ["a stream"],
    });
  });

  it("reports a missing marker and keeps the whole text", () => {
    const draft = parseDraft("  A neuron is a cell.  ");
    expect(draft.validCaseList).toBe(false);
    expect(draft.script).toBe("A neuron is a cell.");
    expect(draft.wordCount).toBe(5);
  });

  it.each([
    "{not json}",
    "{}",
    '{"examples":null}',
    '{"examples":[3]}',
    '{"examples":[],"extra":true}',
  ])("treats an incomplete marker %s as an incomplete draft", (json) => {
    expect(parseDraft(`Text. <!-- lea-cases ${json} -->`)).toMatchObject({
      validCaseList: false,
      examples: [],
    });
  });
  it("requires script text before the marker", () => {
    expect(parseDraft('<!-- lea-cases {"examples":[]} -->').validCaseList).toBe(false);
  });
});
