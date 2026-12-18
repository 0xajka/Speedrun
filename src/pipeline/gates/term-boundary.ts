import { escapeRe } from "./text.ts";

const patterns = new Map<string, RegExp>();

export function labelExpression(label: string, multiple = false): RegExp {
  const key = label.split(/\s+/).map(escapeRe).join("\\s+");
  const body = ["(?<![a-z])", key, "(?![a-z])"].join("");
  if (multiple) return new RegExp(body, "gi");
  const existing = patterns.get(body);
  if (existing) return existing;
  const expression = new RegExp(body, "i");
  patterns.set(body, expression);
  return expression;
}
