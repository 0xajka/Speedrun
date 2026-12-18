import { isToolRequest, type ModelRequest } from "../../model/types.ts";
import type { RawAtom } from "../checks.ts";
import { extractTopic, type TopicInput } from "../extract.ts";
import { type Script, scriptedDeps } from "../fixtures/scripted.ts";
import type { AtomBrief, LibraryPassage } from "../library.ts";

export const BRIEF: AtomBrief = {
  goal: "Compare sample measurements.",
  goalKind: "skill",
  audience: "Analysts",
  depth: "Introductory",
  inScope: ["Measurement conditions"],
  outOfScope: ["Equipment design"],
  objectives: [],
};
export const TOPIC: TopicInput = {
  name: "Drying",
  type: "process",
  learnerCan: "Predict the loss for each sample.",
  evidence: ["page"],
  embedding: [1],
};
export const COMPOUND = "Under dry conditions, sample A may lose 5 mg and sample B may lose 8 mg.";
export const FIRST = "Under dry conditions, sample A may lose 5 mg.";
export const SECOND = "Under dry conditions, sample B may lose 8 mg.";
export const SINGLE = "The lab measures mass with a balance.";
export const claim = (statement: string, quote = COMPOUND) => ({
  statement,
  quote,
  kind: "fact" as const,
});
export const atom = (statement: string, quote = statement) => ({
  ...claim(statement, quote),
  passage: "p1",
});
export const split = () => ({
  record: { refinements: [{ atom: "r1", claims: [claim(FIRST), claim(SECOND)] }] },
});
const keep: Script = (request) => ({
  record: {
    verdicts: [...request.user.matchAll(/^Atom (a\d+) /gm)].map(([, atom]) => ({
      atom,
      verdict: "keep",
      reason: "supported",
    })),
  },
});

export const isRefinement = (request: ModelRequest) =>
  isToolRequest(request) && request.tool.name === "refinements";

export async function run(atoms: readonly RawAtom[], refine: Script = split, judge = keep) {
  const passage: LibraryPassage = {
    id: "page",
    label: "p1",
    sourceId: "source",
    tier: 1,
    sourceDate: "2024-04-17",
    text: atoms.map((a) => a.quote).join(" "),
    embedding: [1],
  };
  const sealed = { ...passage, id: "exam", sourceId: "test", label: "p2", text: "Secret test." };
  const { metered, asked } = scriptedDeps((request, index) => {
    if (isRefinement(request)) return refine(request, index);
    if (request.agent === "atomJudge") return judge(request, index);
    return { record: { atoms, requests: [{ need: "Loss in humid air" }] } };
  });
  const result = await extractTopic(
    BRIEF,
    TOPIC,
    { passages: [passage, sealed], sealedSourceIds: new Set(["test"]) },
    { ...metered, embed: async (texts) => texts.map(() => [1]) },
    { precision: "fine" },
  );
  return { result, asked, calls: metered.costs.filter((cost) => cost.service === "chat") };
}
