import { describe, expect, it } from "vitest";
import * as gates from "./index.ts";

describe("gates public surface", () => {
  it("exports the names the pipeline depends on", () => {
    expect(Object.keys(gates)).toEqual(
      expect.arrayContaining([
        "parseDraft",
        "runDeterministicGates",
        "futureScanHits",
        "isSuggestion",
        "blockingFails",
        "directiveFor",
        "estimateReadingGrade",
        "maskedGrade",
        "houseLint",
      ]),
    );
  });
});
