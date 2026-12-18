import { describe, expect, it } from "vitest";
import { writerAtomIds } from "./code-task-write.ts";
import type { LabelledItem } from "./labels.ts";
import type { QuestionAtom, QuestionTopic } from "./types.ts";

const atom = (id: string, extra: Partial<QuestionAtom> = {}): QuestionAtom => ({
  id,
  kind: "fact",
  statement: id,
  status: "kept",
  notation: null,
  ...extra,
});

const topic: QuestionTopic = {
  id: "t",
  name: "Colour rules",
  learnerCan: null,
  type: "concept",
  atoms: [atom("own"), atom("tested"), atom("pasted", { fromUpload: true })],
};

const item = (atomIds: string[]): LabelledItem => ({
  label: "q1",
  item: {
    id: "code:tested",
    type: "code",
    form: null,
    atomIds,
    sources: [],
    contrast: null,
    disputed: false,
  },
  sources: [],
  contrast: null,
});

describe("writerAtomIds", () => {
  it("leaves out upload atoms the plan does not test", () => {
    expect([...writerAtomIds(topic, [item(["tested"])])].sort()).toEqual(["own", "tested"]);
  });

  it("ignores a tested id the topic does not hold", () => {
    expect([...writerAtomIds(topic, [item(["gone"])])].sort()).toEqual(["own", "tested"]);
  });
});
