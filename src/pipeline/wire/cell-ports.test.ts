import { describe, expect, it } from "vitest";
import { miniCourse } from "../course/fixtures/mini-course.ts";
import { fakeLlm } from "../llm/fake-llm.ts";
import { MODEL_CHOICE, modelChoiceFrom } from "../models.ts";
import { cellPortsFor, SESSION_MAX_WORDS } from "./cell-ports.ts";

const marker = '<!-- lea-cases {"examples": []} -->';
const longScript = `${Array.from({ length: 170 }, () => "word").join(" ")};\n${marker}`;
const shortScript = `A rest symbol marks a pause.\n${marker}`;

function ports(
  editReplies: string[],
  format: "course" | "short-video" = "course",
  injectedDraft: string | null = null,
) {
  const fake = fakeLlm(() => editReplies.shift() ?? shortScript);
  const portsForCell = cellPortsFor({
    course: miniCourse(),
    cell: { kind: "topic", id: "MINI-silence::rest-symbol" },
    llm: fake.llm,
    prompt: { system: "s", user: "u" },
    modelFor: modelChoiceFrom(MODEL_CHOICE),
    format,
    injectedDraft,
    signal: new AbortController().signal,
  });
  return { portsForCell, requests: fake.requests };
}

describe("cellPortsFor", () => {
  it("asks for a length follow-up against one ceiling with the real gate fixes", async () => {
    const { portsForCell, requests } = ports([longScript, shortScript]);
    const draft = { script: "draft", examples: [], validCaseList: false, wordCount: 1 };
    const edited = await portsForCell.edit({ raw: "draft", draft, madeBy: "anthropic" }, [
      "fix it",
    ]);
    expect(edited.madeBy).toBe("anthropic");
    const followUp = requests[1]?.user ?? "";
    expect(followUp).toContain(`Remove at least ${170 - SESSION_MAX_WORDS}`);
    expect(followUp).toContain(`meet the limit of ${SESSION_MAX_WORDS}.`);
    expect(followUp).toContain("paragraph breaks");
    expect(followUp).not.toContain("100 words");
  });

  it("pairs the writer with a checker from another company", () => {
    const { portsForCell } = ports([]);
    expect(portsForCell.pairing).toEqual({
      writer: MODEL_CHOICE.scriptWriter.model,
      checker: MODEL_CHOICE.scriptAccuracyJudge.model,
    });
  });

  it("judges each draft's free gates once even when the paid phase needs them", () => {
    const { portsForCell } = ports([]);
    const draft = { script: "A rest symbol.", examples: [], validCaseList: true, wordCount: 3 };
    const first = portsForCell.deterministicGates(draft);
    const second = portsForCell.deterministicGates(draft);
    expect(second).toEqual(first);
    expect(first.some((gate) => gate.gate === "upcomingTopics")).toBe(false);
  });
});

it.each(["course", "short-video"] as const)(
  "requires valid examples and checks the actual spoken form in %s",
  (format) => {
    const { portsForCell } = ports(
      [],
      format,
      'Keep 101 (clean) leaves. <!-- lea-cases {"examples":[23]} -->',
    );
    const draft = portsForCell.initial?.draft;
    if (!draft) throw new Error("missing draft");
    expect(draft.validCaseList).toBe(false);
    const gates = portsForCell.deterministicGates(draft);
    expect(gates.find((g) => g.gate === "spokenForm")).toBeDefined();
    expect(gates.find((g) => g.gate === "length")?.detail).toBe("6 words (cap 100)");
    expect(
      gates.filter((g) => g.gate === "marker" && !g.pass && portsForCell.isBlocking(g)),
    ).toHaveLength(1);
    for (const gate of ["upcomingAlias", "upcomingTopics", "workingMemory", "accuracy"]) {
      expect(portsForCell.isBlocking({ gate, pass: false, detail: "finding", evidence: [] })).toBe(
        true,
      );
    }
  },
);
