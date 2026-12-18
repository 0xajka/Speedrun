import type { ModelRequest } from "../../types.ts";
import { between, fencedAfter, objectivesIn } from "./prompt-read.ts";

export const planResearch = (request: ModelRequest) => ({
  questions: objectivesIn(between(request.user, "The course outline:")).map((entry) => ({
    objective: entry.label,
    question: "What does a learner need to know first, and what goes wrong most often?",
    evidenceKind: "content",
  })),
});

export const writeSearchQueries = (request: ModelRequest) => ({
  queries: [fencedAfter(request.user, "Outline topic:").slice(0, 200)],
});

export const keepResults = (request: ModelRequest) => ({
  keep: [...between(request.user, "The search results:").matchAll(/^(r\d+): /gm)].map(
    (match) => match[1] ?? "",
  ),
});

export const gradeSource = () => ({
  tier: "1",
  relevant: true,
  reason: "A stand-in reference page written for this topic.",
});

export const writeSealedSet = (request: ModelRequest) => ({
  items: objectivesIn(between(request.user, "Outline topics:", "Passages:")).map((entry) => ({
    text: `Explain ${entry.name} in your own words and name its main parts.`,
    answer: `${entry.name} has a clear purpose and a small set of parts that work together in a fixed order.`,
    kind: "written",
    source: "",
    objective: entry.label,
    inScope: true,
    needsPicture: false,
  })),
});
