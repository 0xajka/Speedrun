import { expect, it } from "vitest";
import { language } from "../../../../contracts/course/notation.ts";
import { scriptedDeps } from "../../atoms/fixtures/scripted.ts";
import { parseCourse } from "../../course/load-course.ts";
import type { OrganizedCourse, PlacedTopic } from "../../organize/types.ts";
import { sha256 } from "../../run/inputs-hash.ts";
import { graphOf } from "../goal.ts";
import { brief, type Claim, claim, placed } from "./fixtures/calendar.ts";
import { type ClaimIndex, stableOrganization } from "./lineage.ts";
import { projectCourse } from "./project.ts";

const day = claim("d", "A day is a unit of time.", "source-1");
const week = claim("w", "A week contains seven days.", "source-1");
const start = claim("s", "The first day starts a new week.", "source-2", "fact");
const index: ClaimIndex = new Map([day, week, start].map((atom) => [atom.id, atom]));

const first = placed("Day", [day]);
const second = { ...placed("Week", [week, start]), learnerCan: "Count weeks." };
const organized: OrganizedCourse = {
  topics: [first, second],
  needs: [{ topic: "Week", needs: "Day", hard: true, reason: "Count days", terms: ["Day"] }],
  order: ["Day", "Week"],
  units: [
    {
      title: "Time",
      lessons: [{ title: "A calendar", bigIdea: "Group the days.", topics: ["Day", "Week"] }],
    },
  ],
  log: [],
};

it("remaps split and merged topics, prerequisite edges, plans and local citations to the same origins", async () => {
  const result = stableOrganization(organized, index);
  const [a, b] = result.order;
  expect(result.needs).toMatchObject([{ topic: b, needs: a }]);
  expect(result.topics.map((t) => t.from)).toEqual([["source-1"], ["source-1", "source-2"]]);
  const { metered } = scriptedDeps((request) => ({
    record: {
      beats: [
        {
          beat: "name and definition",
          atoms: request.user.includes(start.statement) ? ["a1", "a2"] : ["a1"],
        },
        { beat: "one example and why", atoms: [] },
        { beat: "nearest contrast", atoms: [] },
      ],
      imageKind: "drawn",
      sayAs: [],
      otherNames: [],
    },
  }));
  const { file, plans, lineage } = await projectCourse(brief, result, index, metered);
  const reloaded = parseCourse(JSON.parse(JSON.stringify(file)), "course.json");
  expect(sha256(JSON.stringify(reloaded.file))).toBe(plans.courseHash);
  const lesson = reloaded.lessonById.get("GOAL-1");
  const [left, right] = lesson?.topics ?? [];
  expect(lesson?.bigIdea).toBe("Group the days.");
  expect(lesson?.statement).toBe(`${day.statement} ${start.statement}`);
  expect(left?.learnerCan).toBe("Read a date.");
  expect(right?.learnerCan).toBe("Count weeks.");
  expect(left?.definition).toBe(day.statement);
  expect(right?.definition).toBe(week.statement);
  expect(left?.closing).toEqual({ mode: "bound", scopeLimit: day.statement });
  expect(lesson?.atoms).toEqual([day.statement, start.statement]);
  const evidence = plans.cells.flatMap((c) => c.steps.flatMap((s) => s.sources));
  expect(new Set(evidence.map((s) => s.statement))).toEqual(
    new Set([day.statement, week.statement, start.statement, lesson?.statement]),
  );
  expect(lineage.courseHash).toBe(plans.courseHash);
  expect(lineage.bindings).toEqual([
    { id: `GOAL-1::${a}#1`, atom: day.id, statement: day.statement },
    { id: `GOAL-1::${b}#1`, atom: week.id, statement: week.statement },
    { id: `GOAL-1::${b}#2`, atom: start.id, statement: start.statement },
  ]);
  expect(plans.cells.find((c) => c.cell.id === right?.id)?.prior).toMatchObject([
    { topicId: left?.id },
  ]);
});

async function project(
  days: Claim[],
  weeks: Claim[],
  practice: string[],
  close: string[],
  needs = organized.needs,
) {
  const topics = [placed("Day", days), placed("Week", weeks)];
  const claims: ClaimIndex = new Map([...days, ...weeks].map((a) => [a.id, a]));
  const checked = stableOrganization({ ...organized, topics, needs }, claims);
  const { metered } = scriptedDeps((request) => {
    const isWeek = request.user.includes(week.statement);
    return {
      record: {
        beats: [
          { beat: "name and definition", atoms: ["a1"] },
          { beat: "one example and why", atoms: isWeek ? practice : [] },
          { beat: "nearest contrast", atoms: isWeek ? close : [] },
        ],
        imageKind: "drawn",
        sayAs: [],
        otherNames: [],
      },
    };
  });
  const { file, plans, lineage } = await projectCourse(brief, checked, claims, metered);
  const lesson = file.units[0]?.lessons[0];
  const [left, right] = lesson?.topics ?? [];
  return { left, right, lesson, plans, lineage };
}

it("keeps each example with its owner and uses the kit's worked result and linked contrast", async () => {
  const monday = claim("m", "Monday is one day.", "source-1", "example");
  const trap = claim("t", "A day lasts seven weeks.", "source-1", "misconception");
  const caseStudy = claim("e", "A class runs for two weeks.", "source-2", "example");
  const result = claim("r", "The class runs for fourteen days.", "source-2", "fact");
  const compare = claim(
    "c",
    "A week spans seven days, while a day spans one.",
    "source-2",
    "relation",
  );
  const { left, right, lesson, plans, lineage } = await project(
    [day, monday, trap],
    [week, compare, result, caseStudy],
    ["a4", "a3"],
    ["a2"],
  );
  expect(left?.example).toEqual({ label: monday.statement, why: day.statement });
  expect(left?.closing).toEqual({ mode: "misrule", mistakenBelief: trap.statement });
  expect(right?.example).toEqual({ label: caseStudy.statement, why: result.statement });
  expect(right?.closing).toEqual({
    mode: "contrast",
    compareWith: left?.id,
    decidingProperty: compare.statement,
  });
  expect(lesson?.atoms).toEqual([day.statement, compare.statement]);
  expect(lesson?.statement).toBe(compare.statement);
  expect(right?.atoms).toEqual([
    week.statement,
    compare.statement,
    result.statement,
    caseStudy.statement,
  ]);
  expect(lineage.bindings.map((b) => b.atom)).toEqual(["d", "m", "t", "w", "c", "r", "e"]);
  expect(plans.cells.at(-1)?.checks[0]).toMatchObject({
    answer: { sourceIds: [`${right?.id}#3`] },
    feedback: { sourceIds: [`${right?.id}#2`, `${left?.id}#1`] },
  });
});

it("uses an explicit limit and a checked worked exhibit without substituting another example", async () => {
  const calculation = {
    ...claim("r", "Two weeks span fourteen days.", "source-2", "step"),
    notation: { format: "latex", text: String.raw`2 \times 7 \\ = 14`, language: null },
  } as const;
  const limit = claim("l", "A calendar week need not begin on Monday.", "source-2", "limit");
  const { right, lesson } = await project([day], [week, calculation, limit], ["a2"], ["a3"]);
  expect(right?.kit?.exhibits).toMatchObject([
    { id: "r", kind: "worked", alt: calculation.statement },
  ]);
  expect(right?.example).toEqual({ label: calculation.statement, why: week.statement });
  expect(right?.closing).toEqual({ mode: "bound", scopeLimit: limit.statement });
  expect(lesson?.atoms).toEqual([day.statement, week.statement]);
});

it("uses a copied code case or notated step only when assigned to the example beat", async () => {
  const result = claim("r", "The camp lasts fourteen days.", "source-2", "relation");
  const cases: Claim[] = [
    {
      ...claim("c", "The camp uses days = 2 * 7.", "source-2", "fact"),
      notation: { format: "code", text: "days = 2 * 7", language: language.parse("python") },
    },
    {
      ...claim("s", "Multiply the two weeks of camp by seven.", "source-2", "step"),
      notation: { format: "latex", text: String.raw`2 \times 7`, language: null },
    },
  ];
  for (const item of cases) {
    const claims = [week, item, result];
    const assigned = await project([day], claims, ["a2", "a3"], []);
    expect(assigned.right?.example).toEqual({ label: item.statement, why: result.statement });
    const unassigned = await project([day], claims, ["a3"], []);
    expect(unassigned.right?.example).toBeNull();
  }
  const ambiguous = await project([day], [week, ...cases], ["a2", "a3"], []);
  expect(ambiguous.right?.example).toBeNull();
});

it("pairs an earlier explanation with its assigned case and keeps an unassigned case separate", async () => {
  const other = claim("e1", "A workshop lasts three weeks.", "source-2", "example");
  const chosen = claim("e2", "A camp lasts two weeks.", "source-2", "example");
  const reason = claim("r", "The camp covers two groups of seven days.", "source-2", "relation");
  const assigned = await project([day], [week, other, chosen, reason], ["a4", "a3"], []);
  expect(assigned.right?.example).toEqual({ label: chosen.statement, why: reason.statement });
  const unassigned = await project([day], [week, other, reason], ["a3"], []);
  expect(unassigned.right?.example).toEqual({ label: other.statement, why: week.statement });
});

it("does not turn an unrelated prerequisite, a partial word or a soft link into a contrast", async () => {
  const unrelated = claim("r", "A weekday may be a workday.", "source-2", "relation");
  const linked = claim("c", "A week contains more time than one day.", "source-2", "relation");
  for (const [relation, needs] of [
    [unrelated, organized.needs],
    [linked, organized.needs.map((n) => ({ ...n, hard: false }))],
  ] as const) {
    const { right } = await project([day], [week, relation], [], ["a2"], needs);
    expect(right?.closing).toEqual({ mode: "bound", scopeLimit: week.statement });
    expect(right?.example).toBeNull();
  }
});

it("derives the identity from claim membership independently of display order or model title", () => {
  const revised = { ...second, name: "One week", atoms: [...second.atoms].reverse() };
  expect(stableOrganization({ ...organized, topics: [revised, first] }, index).order).toEqual(
    stableOrganization(organized, index).order,
  );
});

it("rejects omission, duplication and changes to independently checked material", () => {
  const variants: [PlacedTopic[], RegExp][] = [
    [[first, placed("Week", [week])], /lost/],
    [[first, placed("Week", [week, day, start])], /repeated/],
    [[first, { ...second, id: "Day" }], /duplicate topic/],
    [[first, placed("Week", [])], /empty topic/],
    [
      [first, placed("Week", [{ ...week, statement: "A week contains eight days." }, start])],
      /unverified/,
    ],
  ];
  for (const [topics, error] of variants)
    expect(() => stableOrganization({ ...organized, topics }, index)).toThrow(error);
});

it("rejects a missing or late prerequisite and changed playback order", () => {
  for (const needs of ["Week", "missing"])
    expect(() =>
      stableOrganization(
        { ...organized, needs: organized.needs.map((n) => ({ ...n, needs })) },
        index,
      ),
    ).toThrow(/prerequisite/);
  expect(() => stableOrganization({ ...organized, order: ["Week", "Day"] }, index)).toThrow(
    /checked order/,
  );
});

it("keeps punctuation and newlines in a title from adding diagram instructions", () => {
  const name = 'A"]\nT5 --> T6\n%%{init}%%<b> #35;';
  const graph = graphOf({ ...organized, topics: [{ ...first, name }, second] });
  expect(graph.split("\n")).toHaveLength(4);
  expect(graph).not.toMatch(/%%|<b>/u);
  expect(graph).toContain("#35;35;");
  expect(graph).toContain("T1 --> T2");
});

const trap = claim("trap", "A week is always five days.", "source-2", "misconception");
const wrong = claim("wrong", "A week can last a month.", "source-2", "misconception");

it("keeps all misconceptions out of teachable facts when a limit wins the closing beat", async () => {
  const limit = claim("limit", "A calendar week need not begin on Monday.", "source-2", "limit");
  const { right, lineage, lesson } = await project(
    [day],
    [week, wrong, limit, trap],
    ["a2"],
    ["a3", "a4"],
  );
  expect(right?.closing).toMatchObject({ mode: "bound", scopeLimit: limit.statement });
  expect(right?.atoms).toEqual([week.statement, limit.statement]);
  for (const item of [trap, wrong]) {
    expect(JSON.stringify(lesson)).not.toContain(item.statement);
    expect(lineage.bindings).toContainEqual(
      expect.objectContaining({ atom: item.id, statement: item.statement, role: "misconception" }),
    );
  }
  expect(lineage.bindings.find((b) => b.atom === "limit")?.id).toBe(`${right?.id}#2`);
});

it("preserves the exact source of a correction when two claims share the same wording", async () => {
  const duplicate = { ...wrong, statement: trap.statement };
  const { right, lineage } = await project([day], [week, duplicate, trap], [], ["a3"]);
  expect(right?.atoms).toEqual([week.statement]);
  expect(right?.closing).toEqual({ mode: "misrule", mistakenBelief: trap.statement });
  const sources = new Map(lineage.bindings.map((b) => [b.id, b.atom]));
  expect(sources.get(`${right?.id}#misconception`)).toBe(trap.id);
  expect(sources.get(`${right?.id}#misconception-1`)).toBe(duplicate.id);
});
