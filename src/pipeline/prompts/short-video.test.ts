import { describe, expect, it } from "vitest";
import { allCells, topicOf } from "../course/cells.ts";
import { miniCourse } from "../course/fixtures/mini-course.ts";
import { sha256 } from "../run/inputs-hash.ts";
import { writerPromptFor } from "./writer-prompt.ts";

const expectedDigests = {
  "MINI-rhythm": "8c502354981b44dd465ad579cfeb93599f5bbb411e92bcc35e4c81dfe882ba08",
  "MINI-rhythm::timing-aid": "1afa318249a25e90c592b04d22521bbafd7ca3cd3154feb13c4d677cfab3e391",
  "MINI-rhythm::click-track": "c474917b5779f5dea17e334c64ee55e04018655301d1e100b805da16f16ed59a",
  "MINI-rhythm::beat-counter": "a6bb2becb5937a8e25b9f28a4b06f99e550b7d40989b056c6620683a20abfa6b",
  "MINI-rhythm::tempo-marking": "23044a7c00b27de28685ce0140f58e85e96313a6df0af27587e659b9355a5f50",
  "MINI-silence::rest-symbol": "2819b79d19df1333d41035f32c47669abbb87bc4b9a87a5264608383fc5cc08f",
};

describe("short-video writer", () => {
  it("pins the full request for each overview, comparison, limit, alias and correction", () => {
    const course = miniCourse();
    const requests = allCells(course).map((cell) => {
      const { system, user } = writerPromptFor(course, cell, "short-video");
      return [cell.id, sha256(`${system}\n\0\n${user}`)];
    });
    expect(Object.fromEntries(requests)).toEqual(expectedDigests);
  });

  it("keeps the family map and supplied boundary on a principle with a teaching kit", () => {
    const course = miniCourse();
    const id = "MINI-rhythm::timing-aid";
    const topic = topicOf(course, id);
    topic.type = "principle";
    topic.closing = { mode: "bound", scopeLimit: topic.definition };
    topic.kit = {
      beats: [{ beat: "A principle", statements: ["A kit only fact."] }],
      otherNames: [],
      sayAs: [],
      exhibits: [],
      imageKind: "none",
    };
    topic.ownerAsks = ["Make the voice more formal."];
    course.file.audience = "Grade 5";
    const video = writerPromptFor(course, { kind: "topic", id }, "short-video");
    expect(sha256(`${video.system}\n\0\n${video.user}`)).toBe(
      "d2316306a2d8d5ec8fe75e139482649f9098c489e4e3c92bb961bdf77e07768f",
    );
    expect(video.user).toContain("## Case assignments");
    expect(video.user).toContain(`- Limit to demonstrate: ${topic.definition}`);
    const lesson = writerPromptFor(course, { kind: "topic", id });
    expect(lesson.user).toContain("A kit only fact.");
    expect(lesson.user).toContain("OWNER REQUESTS");
    expect(lesson.system).toContain("Use 5 as the ceiling for Flesch-Kincaid reading grade.");
  });
});
