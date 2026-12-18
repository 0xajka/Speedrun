import { describe, expect, it } from "vitest";
import { screenGate } from "../gates/output-screen.ts";
import { buildFinals, failedIn, scriptNotes, storedScreen } from "./finals.ts";
import { fixtureFinal, fixtureStored, gate } from "./fixture-cell.ts";
import { fixtureCells, fixtureCourse } from "./fixture-course.ts";
import type { HistoryRow, StoredCell } from "./types.ts";

const course = fixtureCourse();
const advisory = (name: string) => name === "exampleCount";

const meta = { kind: "topic" as const, lessonItemId: "c", term: "t", model: "m", band: null };

const row = (
  stage: HistoryRow["stage"],
  round: number,
  regen: number,
  fails: string[],
): HistoryRow => {
  const judged = {
    allPass: fails.length === 0,
    gates: fails.map((name) => gate(name, false)),
    script: "",
    wordCount: 0,
    madeBy: "anthropic" as const,
    checkedBy: "openai" as const,
  };
  if (stage === "draft") return { ...judged, stage, round: 0, regen: 0, raw: "" };
  if (stage === "edit") return { ...judged, ...meta, stage, round, regen, fixes: [] };
  if (stage === "regen-draft")
    return { ...judged, ...meta, stage, round, regen, rewriteLesson: true };
  return {
    ...judged,
    ...meta,
    stage: "final",
    final: true,
    converged: true,
    rounds: round,
    regens: regen,
    heldOut: null,
  };
};

describe("scriptNotes", () => {
  it("flags semicolons and dashes only", () => {
    expect(scriptNotes("Plain text.")).toEqual([]);
    expect(scriptNotes("A; b — c")).toHaveLength(2);
    expect(scriptNotes("a – b")[0]).toMatch(/dash/);
  });
});

describe("failedIn", () => {
  it("labels draft, edit rounds, and regen drafts, ignoring the final row", () => {
    expect(
      failedIn([
        row("draft", 0, 0, ["accuracy", "length"]),
        row("edit", 1, 0, ["accuracy"]),
        row("regen-draft", 0, 1, ["accuracy"]),
        row("final", 0, 0, ["accuracy"]),
      ]),
    ).toEqual({ accuracy: ["draft", "r1", "regen1"], length: ["draft"] });
  });
});

describe("buildFinals", () => {
  const cells = fixtureCells(course);
  const stored = new Map<string, StoredCell>([
    [
      "T-1.A::alpha",
      fixtureStored({
        final: fixtureFinal({
          script: "Alpha; done.",
          gates: [
            gate("length", true),
            gate("exampleCount", false),
            gate("accuracy", true),
            gate("outputScreen", true),
          ],
        }),
      }),
    ],
    [
      "T-1.A::beta",
      fixtureStored({
        id: "T-1.A::beta",
        term: "beta",
        final: fixtureFinal({ converged: false, wordCount: 6 }),
        escalation: "not converged",
        injectedDraft: "/tmp/beta.txt",
      }),
    ],
    [
      "T-1.B::gamma",
      fixtureStored({ id: "T-1.B::gamma", final: null, error: "boom", escalation: "error: boom" }),
    ],
  ]);
  const finals = buildFinals(course, cells, (cell) => stored.get(cell.id) ?? null, advisory, {
    thisRun: { cellsRun: 3 },
  });

  it("counts a converged script with no passing output screen as escalated", () => {
    const unscreened = buildFinals(
      course,
      cells,
      (cell) =>
        cell.id === "T-1.A::alpha"
          ? fixtureStored({ final: fixtureFinal({ gates: [gate("length", true)] }) })
          : null,
      advisory,
    );
    expect(unscreened.totals).toMatchObject({ converged: 0, escalated: 1 });
    expect(unscreened.cells[0]).toMatchObject({ converged: false, screen: "unscreened" });
  });

  it("counts only scripts that both converged and passed screening in their current form", () => {
    const changed = fixtureFinal();
    const records = new Map([
      ["T-1.A::alpha", fixtureStored({ final: { ...changed, script: "New draft." } })],
      [
        "T-1.A::beta",
        fixtureStored({ id: "T-1.A::beta", final: fixtureFinal({ converged: false }) }),
      ],
      ["T-1.B::gamma", fixtureStored({ id: "T-1.B::gamma" })],
    ]);
    const result = buildFinals(course, cells, (cell) => records.get(cell.id) ?? null, advisory);
    expect(result.cells.map(({ screen, converged }) => [screen, converged])).toEqual([
      ["unscreened", false],
      ["passed", false],
      ["passed", true],
    ]);
    expect(result.totals).toMatchObject({ done: 3, converged: 1, escalated: 2 });
  });

  it("carries who wrote and who checked each script", () => {
    expect(finals.cells[0]).toMatchObject({
      screen: "passed",
      madeBy: "anthropic",
      checkedBy: "stand-in",
      checkerModel: "openai/gpt-6.2-astra",
    });
  });

  it("counts every outcome and totals spend", () => {
    expect(finals.totals).toMatchObject({
      cells: cells.length,
      done: 3,
      converged: 1,
      escalated: 1,
      errored: 1,
      missing: cells.length - 3,
      words: 10,
      costUsd: 1.5,
      inputTokens: 300,
      outputTokens: 150,
      cellSeconds: 6,
      avgCostUsdPerCell: 0.5,
      avgSecondsPerCell: 2,
      thisRun: { cellsRun: 3 },
    });
    expect(finals.course).toEqual({
      name: "Test Course: Basics",
      code: "TST",
      file: "/fixture/course.json",
    });
  });

  it("splits gates from paid judges and marks advisory gates as non-blocking", () => {
    const alpha = finals.cells[0];
    expect(alpha?.gates.exampleCount).toEqual({
      pass: false,
      blocking: false,
      detail: "",
      evidence: [],
    });
    expect(alpha?.gates.length?.blocking).toBe(true);
    expect(Object.keys(alpha?.judges ?? {})).toEqual(["accuracy"]);
    expect(alpha?.notes).toHaveLength(1);
    expect(alpha?.cellFile).toBe("cells/topic-T-1.A_alpha.json");
  });

  it("stamps injected test drafts and keeps a null script for errors", () => {
    expect(finals.cells[1]?.TEST_injectedDraft).toBe("/tmp/beta.txt");
    expect(finals.cells[2]?.script).toBeNull();
    expect(finals.cells[2]?.converged).toBe(false);
  });
});

it("rechecks a legacy verdict only when its checker saw different text", () => {
  const script = "The <em>leaf</em> is green.";
  const legacy = fixtureStored({ final: fixtureFinal({ script }) });
  expect(storedScreen(legacy)).toBe("unscreened");
  expect(storedScreen(fixtureStored())).toBe("passed");
  expect(
    storedScreen(fixtureStored({ final: fixtureFinal({ script, screenedVerbatim: true }) })),
  ).toBe("passed");
});

it.each(["See example.com(now)", "Go to site.app", "Visit evil.c\u043em now.", "Soft\u00adhyphen"])(
  "holds an older proof that did not apply the current code and judge checks to %s",
  (script) => {
    expect(
      storedScreen(fixtureStored({ final: fixtureFinal({ script, screenedVerbatim: true }) })),
    ).toBe("unscreened");
  },
);

it("resumes a script once its ambiguous token was shown to the checker", () => {
  const script = "Store user.email in the form.";
  const gates = [screenGate({ status: "passed", reviewedAddresses: ["user.email"] })];
  expect(
    storedScreen(fixtureStored({ final: fixtureFinal({ script, screenedVerbatim: true, gates }) })),
  ).toBe("passed");
});
