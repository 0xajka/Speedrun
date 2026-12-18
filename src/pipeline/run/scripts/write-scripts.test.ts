import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixtureCourseFile } from "../fixture-course.ts";
import { sha256 } from "../inputs-hash.ts";
import { readJsonFile } from "../json-file.ts";
import { asCourseFile, recapTerm, topicSlug } from "./course-file.ts";
import { asScriptCells } from "./script-cell.ts";
import { writeScripts } from "./write-scripts.ts";

describe("writeScripts", () => {
  it("replaces numbered scripts, keeps other files, writes the cells index", async () => {
    const dir = mkdtempSync(join(tmpdir(), "write-scripts-"));
    const scriptsDir = join(dir, "scripts");
    mkdirSync(scriptsDir);
    writeFileSync(join(scriptsDir, "099-old.txt"), "old");
    writeFileSync(join(scriptsDir, "notes.txt"), "keep");
    const overrides = join(dir, "overrides");
    mkdirSync(overrides);
    writeFileSync(join(overrides, "T-1.B__gamma.txt"), "Gamma override.\n");
    const finalsPath = join(dir, "finals.json");
    writeFileSync(
      finalsPath,
      JSON.stringify({
        cells: ["T-1.A::alpha", "T-1.B::gamma"].map((id) => ({
          id,
          script: `${id} text.`,
          gates: { outputScreen: { pass: true, evidence: id.split("::", 1) } },
          model: "anthropic/claude-fable-5.2",
          madeBy: "anthropic",
          checkedBy: "stand-in",
          checkerModel: "openai/gpt-6.2-astra",
          screenedScriptSha256: sha256(`${id} text.`),
          judges: {},
          converged: true,
          screen: "passed",
          rounds: 0,
          escalation: null,
        })),
      }),
    );
    const order = await writeScripts({
      course: fixtureCourseFile(),
      finalsPath,
      scriptsDir,
      cellsPath: join(dir, "out", "cells.json"),
      overridesDir: overrides,
      screenOverride: async () => ({
        madeBy: "anthropic",
        checkedBy: "stand-in",
        checkerModel: "openai/gpt-6.2-astra",
      }),
    });
    expect(readdirSync(scriptsDir).sort()).toEqual(["001-alpha.txt", "002-gamma.txt", "notes.txt"]);
    expect(readFileSync(join(scriptsDir, "002-gamma.txt"), "utf8")).toBe("Gamma override.\n");
    expect(order.missing).toHaveLength(5);
    const cells = asScriptCells(readJsonFile(join(dir, "out", "cells.json")), "cells.json");
    expect(cells.map((c) => c.stem)).toEqual(["001-alpha", "002-gamma"]);
  });
});

describe("writeScripts with rejected or unscreened scripts", () => {
  it("writes neither the script nor its cells entry, whatever the finals file says", async () => {
    const dir = mkdtempSync(join(tmpdir(), "write-scripts-held-"));
    const scriptsDir = join(dir, "scripts");
    const finalsPath = join(dir, "finals.json");
    const cell = (id: string, script: string, extra: Record<string, unknown>) => ({
      id,
      script,
      gates: { outputScreen: { pass: true } },
      model: "anthropic/claude-fable-5.2",
      madeBy: "anthropic",
      checkedBy: "stand-in",
      checkerModel: "openai/gpt-6.2-astra",
      screenedScriptSha256: sha256(script),
      judges: {},
      rounds: 0,
      escalation: null,
      ...extra,
    });
    writeFileSync(
      finalsPath,
      JSON.stringify({
        cells: [
          cell("T-1.A::alpha", "Alpha is plain.", { converged: true, screen: "passed" }),
          cell("T-1.A::beta", "Visit example.com.", { converged: false, screen: "failed" }),
          cell("T-1.B::gamma", "Gamma from an older run.", { converged: true }),
        ],
      }),
    );
    const cellsPath = join(dir, "cells.json");
    const order = await writeScripts({
      course: fixtureCourseFile(),
      finalsPath,
      scriptsDir,
      cellsPath,
      overridesDir: null,
    });
    expect(order.heldOut).toEqual(["T-1.A::beta", "T-1.B::gamma"]);
    expect(readdirSync(scriptsDir)).toEqual(["001-alpha.txt"]);
    const index: { id: string }[] = JSON.parse(readFileSync(cellsPath, "utf8"));
    expect(index.map((entry) => entry.id)).toEqual(["T-1.A::alpha"]);
  });
});

describe("course file helpers", () => {
  it("validates the course shape", () => {
    expect(asCourseFile(fixtureCourseFile(), "x").courseCode).toBe("TST");
    expect(() => asCourseFile({ courseName: "a" }, "bad.json")).toThrow(/units missing/);
    expect(() =>
      asCourseFile({ courseName: "a", units: [{ unit: 1, lessons: [{}] }] }, "b"),
    ).toThrow(/LESSON lacks/);
  });

  it("derives slugs and recap terms", () => {
    expect(topicSlug("E-1::sodium-ion")).toBe("sodium-ion");
    expect(recapTerm("1.1 Atoms and charge")).toBe("Atoms and charge");
    expect(recapTerm("2.3.1. Keep the first word")).toBe("Keep the first word");
    expect(recapTerm("What was that number?")).toBe("What was that number?");
    expect(recapTerm("12 hours of daylight")).toBe("12 hours of daylight");
    expect(recapTerm("Solo")).toBe("Solo");
  });
});
