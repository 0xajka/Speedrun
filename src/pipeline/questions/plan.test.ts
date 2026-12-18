import { describe, expect, it } from "vitest";
import { POOL, TOPIC } from "./fixtures/topic.ts";
import { labelPlan } from "./labels.ts";
import { planTopic } from "./plan.ts";
import { formLabel, type QuestionAtom } from "./types.ts";

const plan = planTopic(TOPIC, POOL);
const formsOf = (atomId: string) =>
  plan.items
    .filter((item) => item.atomIds.length === 1 && item.atomIds[0] === atomId)
    .map(formLabel);

describe("planTopic", () => {
  it("plans recall and tell-apart for a definition, application and tell-apart for a relation", () => {
    expect(formsOf("def")).toEqual(["recall", "tell_apart"]);
    expect(formsOf("rel")).toEqual(["application", "tell_apart"]);
  });

  it("gives a misconception no question of its own and uses it as a wrong answer", () => {
    expect(formsOf("mis")).toEqual([]);
    const recall = plan.items.find(
      (item) => item.atomIds.join() === "def" && item.form === "recall",
    );
    expect(recall?.sources[0]).toMatchObject({ from: "misconception", atom: { id: "mis" } });
    expect(recall?.sources.some((source) => source.from === "neighbour")).toBe(true);
  });

  it("breaks similarity ties in favour of local contrasts and outside wrong answers", () => {
    const contrast = plan.items.find((item) => item.id === "tell_apart:def");
    expect(contrast?.contrast?.atom.id).toBe("fact");
    expect(contrast?.sources.map((source) => [source.ref, source.atom.id])).toEqual([
      ["s1", "mis"],
      ["s2", "enc"],
      ["s3", "fact"],
    ]);
  });

  it("keeps the closest eligible sources even when they come last", () => {
    const atom = (id: string, embedding: number[], status = "kept"): QuestionAtom => ({
      id,
      statement: id,
      status,
      embedding,
      kind: "fact",
      notation: null,
    });
    const topic = { ...TOPIC, atoms: [atom("test", [1, 0]), atom("local", [1, 1])] };
    const outside = [
      atom("test", [1, 0]),
      atom("disputed", [1, 0], "disputed"),
      atom("a", [-1, 0]),
      atom("b", [0, 1]),
      atom("c", [1, 2]),
      atom("d", [1, 0]),
    ].map((other) => ({ topicName: "Other", atom: other }));
    const question = planTopic(topic, outside).items.find((item) => item.id === "tell_apart:test");
    expect(question?.contrast?.atom.id).toBe("d");
    expect(question?.sources.map((source) => source.atom.id)).toEqual(["d", "local", "c"]);
  });

  it("puts a group order question over the steps, and a number question on a formula atom", () => {
    const order = plan.items.find((item) => item.form === "order");
    expect(order?.atomIds).toEqual(["s1", "s2"]);
    expect(formsOf("num")).toContain("number");
  });

  it("tests a disputed atom only as 'sources disagree' and reports no second form for it", () => {
    const disputed = plan.items.filter((item) => item.atomIds.includes("dis"));
    expect(disputed).toHaveLength(1);
    expect(disputed[0]).toMatchObject({ disputed: true, form: "tell_apart" });
    expect(plan.singleForm).not.toContain("dis");
  });

  it("ends with one written question over the topic's rubric atoms", () => {
    const whole = plan.items.at(-1);
    expect(whole).toMatchObject({ type: "written" });
    expect(whole?.atomIds).toContain("def");
    expect(whole?.atomIds).not.toContain("mis");
  });

  it("plans nothing for a topic with only misconceptions", () => {
    const only = { ...TOPIC, atoms: TOPIC.atoms.filter((atom) => atom.kind === "misconception") };
    expect(planTopic(only, POOL).items).toEqual([]);
  });

  it("adds predict and find-the-bug forms for an atom with code", () => {
    const coded = {
      ...TOPIC,
      atoms: [
        {
          id: "code",
          kind: "fact" as const,
          statement: "A paragraph element is written with p tags.",
          status: "kept",
          notation: { format: "code" as const, text: "<p>Hi</p>" },
        },
      ],
    };
    expect(planTopic(coded, []).items.map(formLabel)).toEqual([
      "recall",
      "predict",
      "find_the_bug",
      "code",
      "written",
    ]);
    expect(planTopic(coded, []).singleForm).toEqual([]);
  });

  it("plans a code task only for HTML, CSS and JavaScript, and predict and find-the-bug for any code", () => {
    const withCode = (language: string | null, text: string) => ({
      ...TOPIC,
      atoms: [
        {
          id: "code",
          kind: "fact" as const,
          statement: "A sample shows the idea.",
          status: "kept",
          notation: { format: "code" as const, text, language },
        },
      ],
    });
    const forms = (language: string | null, text: string) =>
      planTopic(withCode(language, text), []).items.map(formLabel);
    expect(forms("css", "p { color: red; }")).toContain("code");
    expect(forms("javascript", "function add(a, b) { return a + b; }")).toContain("code");
    expect(forms(null, "h1 { font-size: 2rem; }")).toContain("code");
    expect(forms("python", "print(1 + 2)")).toEqual([
      "recall",
      "predict",
      "find_the_bug",
      "written",
    ]);
    const task = planTopic(withCode("html", "<h1>Hi</h1>"), []).items.find(
      (entry) => entry.type === "code",
    );
    expect(task).toMatchObject({ type: "code", form: null, atomIds: ["code"] });
  });

  it("reports an atom with one form only when no neighbour exists", () => {
    const lone = {
      ...TOPIC,
      atoms: [TOPIC.atoms[2] ?? TOPIC.atoms[0]].flatMap((a) => (a ? [a] : [])),
    };
    expect(planTopic(lone, []).singleForm).toEqual(["rel"]);
  });
});

describe("labelPlan", () => {
  it("labels items q1.., atoms a1.. and wrong-answer sources p1.. without ids", () => {
    const labels = labelPlan(TOPIC, plan);
    expect(labels.items[0]?.label).toBe("q1");
    expect(labels.atoms.get("def")).toBe("a1");
    expect(labels.items[0]?.sources[0]?.label).toBe("p1");
  });
});
