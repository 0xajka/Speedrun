import { describe, expect, it } from "vitest";
import { promptText } from "../prompts/untrusted.ts";
import { bindInputs, readMessagePattern, readPrompt } from "./prompt-file.ts";

describe("prompt files", () => {
  it("splits a two-part template at the divider", () => {
    const { system, inputPattern } = readMessagePattern("review/claims.md");
    expect(system.startsWith("Audit the scientific or historical accuracy")).toBe(true);
    expect(system.endsWith("Use assess_narrated_claims for the result.")).toBe(true);
    expect(inputPattern.startsWith("## Evidence packet")).toBe(true);
  });

  it("reads a single prompt without its trailing newline", () => {
    expect(readPrompt("editor/remediate-system.md").endsWith("no code fences.")).toBe(true);
  });

  it("fills every slot and rejects both missing and unexpected inputs", () => {
    expect(bindInputs("A [[x]] B", { x: promptText`$1` }, "t")).toBe("A $1 B");
    expect(() => bindInputs("A [[x]]", {}, "t")).toThrow("unfilled [x]");
    expect(() => bindInputs("A", { x: promptText`1` }, "t")).toThrow("unused [x]");
  });
  it("inserts literal source material once without expanding its contents", () => {
    const data = { body: promptText`$& [[answer]]`, answer: promptText`four` };
    expect(bindInputs("[[body]] / [[answer]] / [[body]]", data, "test")).toBe(
      "$& [[answer]] / four / $& [[answer]]",
    );
  });

  it("accepts only declared fields with valid names", () => {
    expect(() => bindInputs("[[constructor]]", {}, "test")).toThrow("unfilled [constructor]");
    expect(() => bindInputs("[[bad name]]", {}, "test")).toThrow("Invalid binding");
  });
});
