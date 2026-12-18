import { describe, expect, it } from "vitest";
import { lessonIdOf, lessonIdProblems, slugOf, topicIdProblems } from "./topic-id.ts";

describe("topic ids", () => {
  it("reads the slug and the LESSON out of an id", () => {
    expect(slugOf("BRN-1.A.1::parent::proton")).toBe("proton");
    expect(lessonIdOf("BRN-1.A.1::proton")).toBe("BRN-1.A.1");
  });

  it("accepts an id of the form <LESSON id>::<slug>", () => {
    expect(topicIdProblems("BRN-1.A.1::electric-charge", "BRN-1.A.1")).toEqual([]);
  });

  it("rejects an id outside its LESSON and a slug with bad characters", () => {
    const problems = topicIdProblems("BRN-1.B.1::Electric_Charge", "BRN-1.A.1");
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('must start with "BRN-1.A.1::"');
    expect(problems[1]).toContain('"Electric_Charge" must match [a-z0-9-]+');
  });

  it("rejects a LESSON id that is empty or contains the separator", () => {
    expect(lessonIdProblems("")).toHaveLength(1);
    expect(lessonIdProblems("A::B")).toHaveLength(1);
    expect(lessonIdProblems("BRN-1.A.1")).toEqual([]);
  });
});
