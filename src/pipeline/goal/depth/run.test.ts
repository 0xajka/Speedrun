import { describe, expect, it } from "vitest";
import { scriptedDeps } from "../../atoms/fixtures/scripted.ts";
import { BEATS } from "../../atoms/kit.ts";
import type { AtomBrief } from "../../atoms/library.ts";
import { parseCourse } from "../../course/load-course.ts";
import { isToolRequest, type ModelRequest } from "../../model/types.ts";
import type { KeptSource, ResearchRun } from "../../research/session.ts";
import type { GoalOutput } from "../goal.ts";
import { type DepthOptions, deepFromResearch } from "./run.ts";

const brief: AtomBrief = {
  goal: "Interpret a measurement under stated conditions",
  goalKind: "skill",
  audience: "Students",
  depth: "Introductory",
  inScope: ["Measurements"],
  outOfScope: [],
  objectives: [{ label: "o1", name: "Sample mass", unit: "Measurements" }],
};
const whole = "Under dry conditions, sample A may lose 5 mg and sample B may lose 8 mg.";
const first = "Under dry conditions, sample A may lose 5 mg.";
const second = "Under dry conditions, sample B may lose 8 mg.";
const corroboration = "Sample A can lose 5 mg in dry conditions.";
const dissent = "Sample B loses only 3 mg in dry conditions.";
function source(domain: string, text: string, suspect = false): KeptSource {
  return {
    link: `https://${domain}/measurements`,
    domain,
    title: "Mass",
    tier: 1,
    publishedAt: null,
    fetchedAt: "2025-04-16",
    fingerprint: domain,
    passages: [{ heading: null, text, embedding: [1], suspect }],
    reused: false,
    objectives: ["o1"],
    evidenceKinds: [],
  };
}
const research: ResearchRun = {
  sources: [source("a.edu", whole), source("b.org", `${corroboration} ${dissent}`)],
  objectives: [],
  costs: [],
  fetched: [],
  dropped: [],
  verdicts: new Map(),
};
const topic = {
  name: "Sample mass",
  type: "concept",
  learnerCan: "Predict potential mass loss.",
  inScope: true,
};
const claim = (statement: string) => ({ statement, kind: "fact", quote: whole });

function reply(request: ModelRequest) {
  if (!isToolRequest(request)) throw new Error("Expected structured model call");
  const tools = new Map<string, unknown>([
    [
      "sealed",
      {
        items: [
          {
            text: "What could a dry A sample lose?",
            answer: "The expected change is a possible 5 mg decrease.",
            kind: "task",
            source: "",
            inScope: true,
            needsPicture: false,
            objective: "o1",
          },
        ],
      },
    ],
    ["goal_topics", { topics: [topic] }],
    ["source_topics", { topics: [{ ...topic, evidence: ["p1"] }] }],
    ["consolidated_topics", { merges: [], drops: [], renames: [] }],
    ["atoms", { atoms: [{ ...claim(whole), passage: "p1" }], requests: [] }],
    ["refinements", { refinements: [{ atom: "r1", claims: [claim(first), claim(second)] }] }],
    [
      "verdicts",
      {
        verdicts: ["a1", "a2"].map((atom) => ({ atom, verdict: "keep", reason: "Present in p1" })),
      },
    ],
    [
      "coverage",
      {
        objectives: [{ objective: "o1", topics: ["t1"] }],
        questions: [
          {
            question: "q1",
            inScope: true,
            answerable: true,
            atoms: ["a1"],
            answer: first,
            missing: "",
          },
        ],
      },
    ],
    ["soft_links", { links: [] }],
    [
      "course_outline",
      {
        units: [
          {
            title: "Measurements",
            lessons: [{ title: "Sample mass", bigIdea: first, topics: ["t1"] }],
          },
        ],
      },
    ],
    ["coherence_review", { problems: [] }],
    [
      "kit",
      {
        beats: BEATS.concept.map((beat, i) => ({ beat, atoms: i === 0 ? ["a1"] : [] })),
        imageKind: "drawn",
        otherNames: [],
        sayAs: [{ text: "mg", say: "milligrams", form: "word" }],
      },
    ],
  ]);
  if (request.tool.name === "atom_evidence") {
    const confirms = request.user.includes(`"statement":"${first}"`);
    const relation = confirms ? "supports" : "contradicts";
    return {
      primary: "supports",
      reason: "Exact conditions.",
      findings: [
        {
          passage: "p2",
          relation,
          quote: confirms ? corroboration : dissent,
          reason: "Check the mass in dry conditions.",
        },
      ],
    };
  }
  const record = tools.get(request.tool.name);
  if (!record) throw new Error(`Unexpected tool ${request.tool.name}`);
  return record;
}

async function run(
  options: Partial<DepthOptions> = {},
  sources = research.sources,
  withGap = false,
) {
  const { deps, asked } = scriptedDeps((request) => ({
    record:
      withGap && request.agent === "coverageExaminer"
        ? {
            objectives: [{ objective: "o1", topics: [] }],
            questions: [
              {
                question: "q1",
                inScope: true,
                answerable: true,
                atoms: ["a1"],
                answer: first,
                missing: "",
              },
            ],
          }
        : reply(request),
  }));
  const files = new Map<string, unknown>();
  const out: GoalOutput = {
    write: (n, v) => files.set(n, v),
    writeText: (n, v) => files.set(n, v),
    log: () => undefined,
  };
  const unavailable = async (): Promise<never> => {
    throw new Error("Disabled network");
  };
  const result = await deepFromResearch(
    brief,
    { ...research, sources },
    {
      deps: { ...deps, search: unavailable, readPage: unavailable },
      out,
      options: { maxPages: 0, maxSearches: 0, through: "course", ...options },
    },
  );
  return { files, asked, result };
}

describe("deep mode from an indexed library", () => {
  it("splits one statement, researches both claims and teaches only the supported measurement", async () => {
    const { files, asked, result } = await run();
    expect(result.status).toBe("ready");
    expect(files.get("03-atoms.json")).toMatchObject({
      topics: [
        {
          atoms: [
            {
              statement: first,
              refinement: { reason: "separate claims", parent: whole, quote: whole },
            },
            { statement: second, refinement: { parent: whole } },
          ],
        },
      ],
    });
    expect(files.get("03-evidence.json")).toMatchObject({
      summary: { researched: 2, corroborated: 1, contradicted: 1, admitted: 1, publishers: 2 },
      atoms: [
        { admitted: true, evidence: [{ quote: corroboration, start: 0 }] },
        { admitted: false, evidence: [{ quote: dissent }] },
      ],
    });
    const course = parseCourse(files.get("course.json"), "test");
    const topic = course.order[0]?.conceptId ?? "";
    expect(course.topicById.get(topic)).toMatchObject({
      atoms: [first],
      definition: first,
      kit: { sayAs: [{ text: "mg", say: "milligrams", caseSensitive: false }] },
    });
    expect(files.get("04-lineage.json")).toMatchObject({
      bindings: [{ id: `${topic}#1`, statement: first }],
    });
    expect(files.get("05-plans.json")).toMatchObject({
      cells: [{ cell: { id: topic }, checks: [{ kind: "recall" }] }],
    });
    const later = asked.filter((r) =>
      ["kitBuilder", "coverageExaminer", "organizer"].includes(r.agent),
    );
    expect(later.length).toBeGreaterThan(1);
    expect(later.every((r) => !r.user.includes(second))).toBe(true);
    expect(asked.filter((r) => r.label === "atom evidence")).toHaveLength(2);
    expect(
      asked.filter((r) => r.user.includes("What could a dry A sample lose?")).map((r) => r.agent),
    ).toEqual(["coverageExaminer"]);
    expect(asked.some((r) => r.user.includes("The expected change is a possible"))).toBe(false);
    expect(files.get("03-coverage.json")).toMatchObject({
      answers: [{ id: expect.stringMatching(/^q-/u), atoms: [expect.stringMatching(/^a-/u)] }],
    });
  });
  it("produces stable evidence, course, graph and plan IDs on independent reruns", async () => {
    const a = await run();
    const b = await run();
    expect(a.result).toEqual(b.result);
    expect([...a.files]).toEqual([...b.files]);
  });
  it.each(["research", "holdout", "atoms", "evidence", "coverage"] as const)(
    "stops after %s without generating scripts or material",
    async (through) => {
      const { files, asked, result } = await run({ through });
      expect(result).toEqual({ status: "stopped", stage: through });
      expect([...files.keys()].at(-1)).toContain(through);
      expect(asked.some((r) => r.agent === "kitBuilder")).toBe(false);
    },
  );
  it("excludes suspect sources and emits no course if the only corroboration disappears", async () => {
    const { result, files } = await run({}, [
      source("a.edu", whole),
      source("b.org", corroboration, true),
    ]);
    expect(result).toMatchObject({ status: "blocked", stage: "evidence" });
    expect(files.get("03-evidence.json")).toMatchObject({ summary: { insufficient: 2 } });
    expect(files.has("course.json")).toBe(false);
  });
  it("blocks before independent checks when the explicit claim cap is exceeded", async () => {
    const { result, asked } = await run({ maxAtoms: 1 });
    expect(result).toMatchObject({ status: "blocked", stage: "atoms" });
    expect(asked.some((r) => r.label === "atom evidence")).toBe(false);
  });
  it("separates baseline corroboration from the course admission threshold", async () => {
    const { result, files, asked } = await run({ minPublishers: 3 });
    expect(result).toMatchObject({ status: "blocked", stage: "evidence" });
    expect(files.get("03-evidence.json")).toMatchObject({
      summary: { minPublishers: 3, admitted: 0, corroborated: 1, contradicted: 1, searched: 0 },
      atoms: [
        { status: "corroborated", supportingPublishers: 2, admitted: false },
        { status: "contradicted", admitted: false },
      ],
      excluded: [
        { reason: "2 of 3 required publishers support this claim" },
        { reason: "contradicted" },
      ],
    });
    expect(asked.some((r) => r.agent === "kitBuilder")).toBe(false);
  });
  it("blocks corroboration that depends on a single publisher when a backup is required", async () => {
    const { result } = await run({ requireBackup: true });
    expect(result).toMatchObject({ status: "blocked", stage: "evidence" });
  });
  it("retains the coverage gap for inspection and does not publish a partial course", async () => {
    const { result, files } = await run({}, research.sources, true);
    expect(result).toMatchObject({ status: "blocked", stage: "coverage" });
    expect(files.get("03-coverage.json")).toMatchObject({
      coverage: { objectives: { covered: 0, total: 1 } },
    });
    expect(files.has("course.json")).toBe(false);
  });
});
