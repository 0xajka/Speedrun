import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AGENT_LIST,
  type Agent,
  type AgentStage,
  COURSE_AGENTS,
  readsOutsideText,
  toolPermissionViolations,
} from "./agents.ts";

const SPEC = new URL("../../docs/pipeline/agents.md", import.meta.url);

const SPEC_STAGE: Readonly<Record<AgentStage, string>> = {
  "1": "1",
  "2": "2",
  "3": "3",
  "4": "4",
  "5": "5",
  "6": "6",
  runTime: "run time",
  afterBuild: "after",
};

function specAgentRows(): { name: string; stage: string }[] {
  const spec = readFileSync(SPEC, "utf8");
  return spec
    .split("\n")
    .filter((line) => line.startsWith("| ") && !line.startsWith("| Agent |"))
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .map((cells) => ({ name: cells[1] ?? "", stage: cells[2] ?? "" }));
}

const searcher: Agent = {
  name: "Searcher",
  stage: "2",
  reads: ["research-question"],
  tools: ["exa-search"],
  output: "links-only",
};

describe("agent registry", () => {
  it("matches the course-creation agents table: 25 agents, each with its stage", () => {
    const rows = specAgentRows();
    expect(rows).toHaveLength(25);
    const pairs = new Set(
      Object.values(COURSE_AGENTS).map((agent) => `${agent.name} @ ${SPEC_STAGE[agent.stage]}`),
    );
    expect(pairs).toEqual(new Set(rows.map((row) => `${row.name} @ ${row.stage}`)));
  });

  it("gives every request its own id, splitting only the script judges", () => {
    const idsByName = new Map<string, string[]>();
    for (const [id, agent] of Object.entries(COURSE_AGENTS)) {
      idsByName.set(agent.name, [...(idsByName.get(agent.name) ?? []), id]);
    }
    expect(Object.keys(COURSE_AGENTS)).toHaveLength(26);
    expect([...idsByName].filter(([, ids]) => ids.length > 1)).toEqual([
      ["Script judges", ["scriptAccuracyJudge", "scriptJudge"]],
    ]);
  });

  it("gives no tool to any agent that reads source or other outside text", () => {
    const sourceReaders = AGENT_LIST.filter(readsOutsideText);
    expect(sourceReaders.length).toBeGreaterThan(0);
    expect(sourceReaders.filter((agent) => agent.tools.length > 0)).toEqual([]);
  });

  it("has no agent that sees outside text and holds a tool", () => {
    expect(toolPermissionViolations(AGENT_LIST)).toEqual([]);
  });

  it("fails on an agent given both outside text and a tool", () => {
    const planted: Agent = {
      name: "Planted reader",
      stage: "3",
      reads: ["passages"],
      tools: ["read-course"],
      output: "record",
    };
    expect(toolPermissionViolations([...AGENT_LIST, planted])).toEqual(["Planted reader"]);
  });

  it.each([
    ["a second tool", { ...searcher, tools: ["exa-search", "read-course"] }],
    ["a record output instead of links", { ...searcher, output: "record" }],
    ["passages to read", { ...searcher, reads: ["research-question", "passages"] }],
  ] satisfies [string, Agent][])("fails on a search agent given %s", (_label, agent) => {
    expect(toolPermissionViolations([agent])).toEqual(["Searcher"]);
  });
});
