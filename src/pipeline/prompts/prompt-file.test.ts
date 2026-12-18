import { describe, expect, it } from "vitest";
import {
  fillTemplate,
  guardrailsText,
  PROMPT_FILES,
  readMessagePair,
  separateMessages,
} from "./prompt-file.ts";

describe("prompt templates", () => {
  it("splits system text from the user template at the divider", () => {
    expect(separateMessages("  system text \n---\n\n user [[x]] \n", "t")).toEqual({
      system: "system text",
      inputPattern: "user [[x]]",
    });
  });

  it("refuses a template with no divider", () => {
    expect(() => separateMessages("no divider", "t")).toThrow("separateMessages: t");
  });

  it("loads the type templates and the recap template", () => {
    expect(readMessagePair("topic-types/concept.md").inputPattern).toContain("[[skillRecord]]");
    expect(readMessagePair(PROMPT_FILES.lesson).inputPattern).toContain("[[lessonSkills]]");
    expect(guardrailsText().startsWith("QA GATES")).toBe(true);
  });
});

describe("fillTemplate", () => {
  it("replaces every occurrence of each placeholder", () => {
    expect(fillTemplate("[[a]] and [[a]] then [[b]]", { a: "x", b: "$&" }, "t")).toBe(
      "x and x then $&",
    );
  });

  it("refuses a template with a placeholder left", () => {
    expect(() => fillTemplate("[[a]] [[missing]]", { a: "x" }, "topic a")).toThrow(
      "No value supplied for [[missing]] in topic a.",
    );
  });
});
