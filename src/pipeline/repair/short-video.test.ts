import { describe, expect, it } from "vitest";
import { SameCompanyCheckError } from "../judges/company.ts";
import { SpendCapError } from "../llm/errors.ts";
import { InvalidModelReply, ModelRefusal } from "../llm/reply.ts";
import { repairCell } from "./repair-cell.ts";
import { CHECKER, harness, WRITER } from "./repair-cell-fixture.ts";

describe("short-video repair", () => {
  it("accepts the first clean script without requesting a repair", async () => {
    const { ports, calls } = harness({
      drafts: ["fine"],
      edit: (s) => s,
      mayRepair: async () => false,
    });
    const outcome = await repairCell({ ...ports, format: "short-video" });
    expect(outcome).toMatchObject({ status: "passed", rounds: 0, regens: 0 });
    expect(outcome.history.map((row) => row.stage)).toEqual(["draft"]);
    expect(calls.checks).toEqual([{ writer: "anthropic", checkerModel: CHECKER }]);
  });

  it("stops as soon as a regenerated draft passes", async () => {
    const { ports, calls } = harness({ drafts: ["WRONG", "fine"], edit: (s) => s });
    const outcome = await repairCell({ ...ports, format: "short-video" });
    expect(outcome).toMatchObject({ status: "passed", rounds: 2, regens: 1 });
    expect(calls.edits).toHaveLength(2);
    expect(outcome.history.at(-1)).toMatchObject({
      stage: "final",
      script: "fine",
      converged: true,
    });
  });

  it("propagates a refusal from the original writer without starting a course fallback", async () => {
    const error = new ModelRefusal("scriptWriter", WRITER);
    const { ports } = harness({ drafts: [], edit: (s) => s });
    const models: string[] = [];
    await expect(
      repairCell({
        ...ports,
        format: "short-video",
        generate: async (_, model) => {
          models.push(model);
          throw error;
        },
      }),
    ).rejects.toBe(error);
    expect(models).toEqual([WRITER]);
  });

  it("bounds edits by draft even if the same gate keeps failing and records the final blockers", async () => {
    const { ports, calls } = harness({
      drafts: ["WRONG", "WRONG again", "WRONG once more"],
      edit: (_, n) => `WRONG ${n}`,
      upstream: { tried: new Set() },
    });
    const outcome = await repairCell({ ...ports, format: "short-video" });
    expect(outcome).toMatchObject({
      status: "heldOut",
      reason: "failed every check",
      detail:
        "not converged after 14 edit round(s) and 2 regeneration(s); still blocking: accuracy (accuracy detail)",
      checkedBy: "openai",
      rounds: 14,
      regens: 2,
      routes: [],
      final: { draft: { script: "WRONG 14" }, madeBy: "anthropic" },
    });
    expect(outcome.history.map((row) => row.stage)).toEqual([
      "draft",
      ...Array(6).fill("edit"),
      "regen-draft",
      ...Array(4).fill("edit"),
      "regen-draft",
      ...Array(4).fill("edit"),
      "final",
    ]);
    expect(calls.generate).toEqual([
      { model: WRITER, dossier: null },
      ...[1, 2].map((regen) => ({
        model: WRITER,
        dossier: `PREVIOUS ATTEMPT FAILED (regen ${regen}/2). Start again with the original assignment. Resolve these blockers in the new draft:\n- accuracy: accuracy detail`,
      })),
    ]);
    expect(calls.checks).toHaveLength(17);
    expect(calls.checks.every(({ checkerModel }) => checkerModel === CHECKER)).toBe(true);
  });

  it("gives unchanged scripts a second edit per draft, then checks and edits a fresh draft", async () => {
    const { ports, calls } = harness({
      drafts: ["WRONG", "LONG WRONG", "LONG"],
      edit: (script, n) => (n === 5 ? "fine" : script),
    });
    const outcome = await repairCell({ ...ports, format: "short-video" });
    expect(outcome).toMatchObject({ status: "passed", rounds: 5, regens: 2 });
    expect(calls.edits).toEqual([
      ["fix accuracy"],
      ["fix accuracy"],
      ["fix length", "fix accuracy"],
      ["fix length", "fix accuracy"],
      ["fix length"],
    ]);
  });

  it("settles each admitted edit and will not regenerate past the run ceiling", async () => {
    let settled = 0;
    const { ports, calls } = harness({
      drafts: ["WRONG"],
      edit: (s) => s,
      mayRepair: async () => settled < 2,
      repaired: async () => {
        settled += 1;
      },
    });
    expect(await repairCell({ ...ports, format: "short-video" })).toMatchObject({
      status: "heldOut",
      reason: "run ceiling",
      rounds: 2,
      regens: 0,
    });
    expect(calls.generate).toHaveLength(1);
    expect(settled).toBe(2);
  });

  it("still refuses a script checked by the writer's company", async () => {
    const { ports } = harness({
      drafts: ["fine"],
      edit: (s) => s,
      pairing: { writer: WRITER, checker: WRITER },
    });
    await expect(repairCell({ ...ports, format: "short-video" })).rejects.toThrow(
      SameCompanyCheckError,
    );
  });

  it("checks the spend cap before each edit and regeneration", async () => {
    let checked = 0;
    const { ports, calls } = harness({
      drafts: ["WRONG"],
      edit: (s) => s,
      checkBudget: () => {
        if (++checked === 4) throw new SpendCapError(10, 5);
      },
    });
    await expect(repairCell({ ...ports, format: "short-video" })).rejects.toThrow(SpendCapError);
    expect(calls.edits).toHaveLength(2);
    expect(calls.generate).toHaveLength(1);
  });

  it.each([new InvalidModelReply("truncated"), new ModelRefusal("surgicalEditor", WRITER)])(
    "settles a failed edit once and reports %s without changing writers",
    async (error) => {
      let settled = 0;
      const { ports, calls } = harness({
        drafts: ["WRONG"],
        edit: () => {
          throw error;
        },
        repaired: async () => {
          settled += 1;
        },
      });
      await expect(repairCell({ ...ports, format: "short-video" })).rejects.toBe(error);
      expect(calls.generate).toHaveLength(1);
      expect(settled).toBe(1);
    },
  );
});
