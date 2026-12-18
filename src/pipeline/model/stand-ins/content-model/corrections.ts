import { z } from "zod";
import type { ModelRequest } from "../../types.ts";
import { fencedAfter } from "./prompt-read.ts";

const courseAtoms = z.array(
  z.object({
    atomId: z.string(),
    statement: z.string(),
    quote: z.string().nullable(),
    passageId: z.string().nullable(),
  }),
);

const codeFindings = z.array(z.object({ atomId: z.string(), evidence: z.string() }));

export function checkCorrection(request: ModelRequest): unknown {
  const atoms = courseAtoms.parse(JSON.parse(fencedAfter(request.user, "FACTS THE COURSE STATES")));
  const findings = codeFindings.parse(JSON.parse(fencedAfter(request.user, "WHAT CODE FOUND")));
  const quoted = atoms.filter((atom) => atom.quote !== null && atom.passageId !== null);
  const faulty = findings
    .map((finding) => quoted.find((atom) => atom.atomId === finding.atomId))
    .find((atom) => atom !== undefined);
  if (faulty !== undefined) {
    return {
      verdict: "confirmed",
      fault: "atom",
      atomId: faulty.atomId,
      correctedStatement: faulty.quote,
      reason: "Stand-in checker: the atom's statement does not match its own stored quote.",
      quotes: [{ passageId: faulty.passageId, text: faulty.quote }],
    };
  }
  const first = quoted[0];
  if (first === undefined) {
    return {
      verdict: "unconfirmed",
      fault: "none",
      atomId: null,
      correctedStatement: null,
      reason: "Stand-in checker: no stored quote to check against.",
      quotes: [],
    };
  }
  return {
    verdict: "declined",
    fault: "none",
    atomId: first.atomId,
    correctedStatement: null,
    reason: "Stand-in checker: the stored passage supports what the course says.",
    quotes: [{ passageId: first.passageId, text: first.quote }],
  };
}
