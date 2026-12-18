import { passingReply } from "../../../judges/judge-replies.ts";
import type { ModelRequest } from "../../types.ts";
import { fencedAfter } from "./prompt-read.ts";

const FUTURE_TERM_JUDGE = "classify unfamiliar words";

function incidentalTerms(request: ModelRequest) {
  const flagged = fencedAfter(request.user, "Vocabulary to classify");
  return {
    verdicts: [...flagged.matchAll(/^- (.+)$/gm)].map((hit) => ({
      term: hit[1] ?? "",
      acceptable: true,
      reason: "Ordinary words in the stand-in script.",
    })),
  };
}

export const judgeScript = (request: ModelRequest): unknown =>
  request.label === FUTURE_TERM_JUDGE
    ? incidentalTerms(request)
    : JSON.parse(passingReply(request));
