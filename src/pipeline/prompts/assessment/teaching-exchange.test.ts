import { describe, expect, it } from "vitest";
import { miniCourse } from "../../course/fixtures/mini-course.ts";
import type { Cell } from "../../course/types.ts";
import { teachingExchangeFor, teachingPlanFor } from "./teaching-plan.ts";

const lessonId = "MINI-rhythm";
const map: Cell = { kind: "topic", id: `${lessonId}::click-track` };

describe("locating a response in narration", () => {
  it("extracts the actual question and answer without guessing at English question words or reading a marker", () => {
    const plan = teachingPlanFor(miniCourse(), map);
    const script = [
      "地図の色を見ます。",
      "投票の地図です。何を表していますか？地域ごとの値です。",
      "点の数とは違います。",
      '<!-- lea-cases {"examples": []} -->',
    ].join("\n\n");
    expect(teachingExchangeFor(plan, script)).toEqual({
      cue: "何を表していますか？",
      answer: "地域ごとの値です。",
      feedback: "点の数とは違います。",
    });
    expect(teachingExchangeFor(plan, "One.\n\nOne.\n\nOne.")).toBeNull();
    expect(
      teachingExchangeFor(plan, "Rule.\n\nThis is a statement. A response.\n\nFeedback."),
    ).toBeNull();
    expect(teachingExchangeFor(plan, "قاعدة.\n\nما الجواب؟ اثنان.\n\nسبب.")).toMatchObject({
      cue: "ما الجواب؟",
    });
  });
});
