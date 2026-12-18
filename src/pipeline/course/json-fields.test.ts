import { describe, expect, it } from "vitest";
import {
  fieldReader,
  readArray,
  readNullableString,
  readNumber,
  readOptionalString,
  readOptionalStringArray,
  readString,
  readStringArray,
} from "./json-fields.ts";

function readerOf(object: unknown) {
  const problems: string[] = [];
  return { problems, reader: fieldReader(object, "thing", problems) };
}

describe("field readers", () => {
  it("reads well-typed fields without problems", () => {
    const { problems, reader } = readerOf({ a: "x", n: 2, list: ["p"], nothing: null, items: [1] });
    expect(readString(reader, "a")).toBe("x");
    expect(readNumber(reader, "n")).toBe(2);
    expect(readStringArray(reader, "list")).toEqual(["p"]);
    expect(readNullableString(reader, "nothing")).toBeNull();
    expect(readNullableString(reader, "absent")).toBeNull();
    expect(readOptionalString(reader, "absent")).toBeUndefined();
    expect(readOptionalStringArray(reader, "absent")).toBeUndefined();
    expect(readArray(reader, "items")).toEqual([1]);
    expect(problems).toEqual([]);
  });

  it("records a problem for each wrong type and returns a fallback", () => {
    const { problems, reader } = readerOf({ a: 1, n: "2", list: [1], items: {}, opt: 3 });
    expect(readString(reader, "a")).toBe("");
    expect(readNumber(reader, "n")).toBe(0);
    expect(readStringArray(reader, "list")).toEqual([]);
    expect(readArray(reader, "items")).toEqual([]);
    expect(readOptionalString(reader, "opt")).toBeUndefined();
    expect(readNullableString(reader, "opt")).toBeNull();
    expect(problems).toHaveLength(6);
    expect(problems[0]).toBe("Expected text at thing.a.");
  });

  it("flags a value that is not an object", () => {
    const { problems } = readerOf([1]);
    expect(problems).toEqual(["Expected a JSON object at thing."]);
  });
});
