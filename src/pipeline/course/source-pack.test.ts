import { describe, expect, it } from "vitest";
import { topicOf } from "./cells.ts";
import { renderFamilyMap } from "./family-map.ts";
import { miniCourse } from "./fixtures/mini-course.ts";
import { lessonPack, topicPack } from "./source-pack.ts";

describe("topicPack", () => {
  const course = miniCourse();

  it("leads with the definition, then topic facts, then LESSON facts, dropping repeats", () => {
    const pack = topicPack(course, "MINI-rhythm::timing-aid");
    expect(pack.claims).toEqual([
      {
        text: "Timing aid (definition): A timing aid helps a player follow the beat.",
        scope: "concept",
      },
      { text: "A timing aid can mark each new beat.", scope: "concept" },
      { text: "a beat is a unit of musical time.", scope: "concept" },
      { text: "Timing aids help players stay together.", scope: "lesson" },
    ]);
    expect(pack.boundary).toEqual([
      "Limiting case for Timing aid: A list of song titles gives no cue to follow the beat.",
    ]);
    expect(topicPack(course, "MINI-rhythm::timing-aid", true)).toEqual(pack);
    expect(renderFamilyMap(course, pack.lessonId, true)).toEqual(
      renderFamilyMap(course, pack.lessonId),
    );
  });

  it("includes the partner case and explains why it falls outside the target category", () => {
    const pack = topicPack(course, "MINI-rhythm::beat-counter");
    expect(pack.examples).toEqual([{ entity: 'a recorded "tick" loop', role: "near-miss" }]);
    expect(pack.boundary).toEqual([
      "Beat (pulse) counter versus Click track (A click track plays short sounds to mark the beat.): reading the beat number versus hearing a click",
    ]);
  });

  it("omits unsupported limits on request while preserving legacy source packs and family maps", () => {
    for (const placeholder of [null, "Stay within the supplied facts."]) {
      const input = miniCourse();
      const lessonId = "MINI-rhythm";
      const topic = topicOf(input, `${lessonId}::timing-aid`);
      topic.closing = { mode: "bound", scopeLimit: placeholder ?? topic.definition };
      expect(topicPack(input, topic.id, true).boundary).toEqual([]);
      expect(renderFamilyMap(input, lessonId, true)).not.toContain('"action":"limit"');
      expect(topicPack(input, topic.id).boundary).toEqual([
        `Limiting case for Timing aid: ${topic.closing.scopeLimit}`,
      ]);
      expect(renderFamilyMap(input, lessonId)).toContain('"action":"limit"');
    }
  });

  it("puts a misrule topic's misconception in the pack", () => {
    const pack = topicPack(course, "MINI-silence::rest-symbol");
    expect(pack.examples).toEqual([
      { entity: "the short mark in a drum part — it calls for one silent beat", role: "anchor" },
    ]);
    expect(pack.misconceptions).toEqual([
      "Some think a rest stops the beat. The beat goes on while the player stays silent.",
    ]);
    expect(pack.boundary).toEqual([]);
  });
});

describe("lessonPack", () => {
  it("holds the statement, LESSON facts and every topic definition", () => {
    const pack = lessonPack(miniCourse(), "MINI-rhythm");
    expect(pack.claims.map((claim) => claim.text)).toHaveLength(7);
    expect(pack.claims.every((claim) => claim.scope === "lesson")).toBe(true);
    expect(pack.misconceptions).toHaveLength(1);
    expect(lessonPack(miniCourse(), "MINI-silence").misconceptions).toEqual([]);
  });
});
