import { describe, expect, it } from "vitest";
import { splitTitle, topicLine } from "./title.ts";

describe("title", () => {
  it("splits a numbered title and joins it with one space", () => {
    expect(splitTitle(" 1.2  Cells and ions ")).toEqual({
      topicId: "1.2",
      topicName: "Cells and ions",
    });
    expect(topicLine("1.2  Cells and ions")).toBe("1.2 Cells and ions");
  });

  it("keeps an unnumbered title as the name", () => {
    expect(splitTitle(" Map parts ")).toEqual({ topicId: "", topicName: "Map parts" });
    expect(topicLine("Map parts")).toBe("Map parts");
  });
});
