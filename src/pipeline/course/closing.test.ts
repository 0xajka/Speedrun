import { expect, it } from "vitest";
import { readClosing } from "./closing.ts";
import { fieldReader } from "./json-fields.ts";

function inspect(row: unknown) {
  const problems: string[] = [];
  const result = readClosing(fieldReader(row, "time", problems));
  return { problems, result };
}

it.each([
  { mode: "contrast", compareWith: "pulse", decidingProperty: "sound versus duration" },
  { mode: "misrule", mistakenBelief: "A pause stops the beat." },
  { mode: "bound", scopeLimit: "Listening without a score" },
])("preserves the full $mode assignment", (closing) => {
  expect(inspect({ closing })).toEqual({ problems: [], result: closing });
});

it.each([
  [{}, "Missing time.closing"],
  [{ closing: { mode: "contrast", compareWith: "pulse" } }, "decidingProperty"],
  [{ closing: { mode: "contrast", decidingProperty: "sound" } }, "compareWith"],
  [{ closing: { mode: "misrule", mistakenBelief: "  " } }, "mistakenBelief"],
  [{ closing: { mode: "bound", scopeLimit: null } }, "scopeLimit"],
  [{ closing: { mode: "other" } }, "time.closing.mode"],
] as const)("reports the invalid closing field in %j", (row, field) => {
  expect(inspect(row).problems.join(" ")).toContain(field);
});
