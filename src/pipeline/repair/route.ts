import type { Diagnosis, Route } from "./types.ts";

const REASONS: Readonly<Record<Diagnosis["sendTo"], string>> = {
  research: "the facts are too thin: back to targeted research on this topic",
  split: "the topic holds too much: split it in two and re-pack the lesson",
  retype: "the beats of its type are missing: re-type it and use that type's prompt",
  ordering: "a prerequisite is missing or out of order: back to ordering",
};

export function splitParts(statements: readonly string[]): [string[], string[]] {
  const middle = Math.ceil(statements.length / 2);
  return [statements.slice(0, middle), statements.slice(middle)];
}

export function routeFor(diagnosis: Diagnosis, statements: readonly string[]): Route {
  const detail = REASONS[diagnosis.sendTo];
  return diagnosis.sendTo === "split"
    ? { gate: diagnosis.gate, kind: "split", detail, parts: splitParts(statements) }
    : { gate: diagnosis.gate, kind: diagnosis.sendTo, detail };
}
