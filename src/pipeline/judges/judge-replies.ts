import { type FakeLlm, fakeLlm } from "../llm/fake-llm.ts";
import type { ModelRequest, ToolSchema } from "../model/types.ts";

interface JudgeReplies {
  outputScreen?: string | undefined;
  accuracy?: string | undefined;
  exampleFit?: string | undefined;
  workingMemory?: string | undefined;
  elements?: string | undefined;
  future?: string | undefined;
}

const verdict = { pass: true, reason: "ok" };

export const PASSING_REPLIES: Record<keyof JudgeReplies, string> = {
  outputScreen: JSON.stringify({ verdict: "pass", findings: [] }),
  accuracy: JSON.stringify({ pass: true, concerns: [], rationale: "accurate" }),
  exampleFit: JSON.stringify({ concerns: [], rationale: "fits" }),
  workingMemory: JSON.stringify({
    elements: [],
    simultaneousIdeas: 2,
    deferrals: [],
    note: "light",
  }),
  elements: "{}",
  future: JSON.stringify({ verdicts: [] }),
};

export function judgeKind(request: Pick<ModelRequest, "label">): keyof JudgeReplies {
  if (request.label.startsWith("output-screen ")) return "outputScreen";
  if (request.label === "verify narrated claims") return "accuracy";
  if (request.label === "check case alignment") return "exampleFit";
  if (request.label === "weigh interacting ideas") return "workingMemory";
  if (request.label.startsWith("check teaching moves")) return "elements";
  if (request.label === "classify unfamiliar words") return "future";
  throw new Error(`judgeKind: unexpected call ${request.label}`);
}

export function passingReply(
  request: Pick<ModelRequest, "label" | "system" | "user"> & { tool?: ToolSchema },
): string {
  const category = judgeKind(request);
  const required = request.tool?.input_schema.required;
  if (category === "accuracy" && Array.isArray(required) && !required.includes("pass"))
    return JSON.stringify({ concerns: [], rationale: "accurate" });
  if (category === "elements") {
    const keys = request.system.split("Required keys: ").at(-1)?.split(", ") ?? [];
    return JSON.stringify(Object.fromEntries(keys.map((key) => [key, verdict])));
  }
  if (category === "future") {
    const hits = request.user.split("Vocabulary to classify").at(-1) ?? "";
    return JSON.stringify({
      verdicts: [...hits.matchAll(/^- (.+)$/gm)].map((hit) => ({
        term: hit[1],
        acceptable: false,
        reason: "specialized",
      })),
    });
  }
  return PASSING_REPLIES[category];
}

export function fakeJudges(replies: (request: ModelRequest) => JudgeReplies = () => ({})): FakeLlm {
  return fakeLlm((request) => {
    const category = judgeKind(request);
    return replies(request)[category] ?? passingReply(request);
  });
}
