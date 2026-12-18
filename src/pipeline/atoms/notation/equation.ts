import {
  isConstantNode,
  isFunctionNode,
  isOperatorNode,
  isParenthesisNode,
  isSymbolNode,
  type MathNode,
  parse,
} from "mathjs";

import { expressionLines, LEADING_RELATION, mathsTokens, RELATION } from "./tokens.ts";
import { unitName } from "./units.ts";

const MAX_LINE = 240;

const CONSTANTS = new Set(["pi"]);
const FUNCTIONS = new Set(["sqrt", "abs"]);
const OPERATORS = new Set([
  "add",
  "subtract",
  "multiply",
  "divide",
  "pow",
  "unaryMinus",
  "unaryPlus",
]);

export type Relation = "<=" | ">=" | "!=" | "≈" | "=" | "<" | ">";

export interface Side {
  readonly text: string;
  readonly node: MathNode;
  readonly names: readonly string[];
}

export interface Step {
  readonly line: number;
  readonly continues: boolean;
  readonly left: Side;
  readonly relation: Relation;
  readonly right: Side;
}

function isRelation(text: string): text is Relation {
  return RELATION.test(text) && text.replace(RELATION, "") === "";
}

function allowed(node: MathNode): boolean {
  if (isConstantNode(node)) return typeof node.value === "number";
  if (isSymbolNode(node) || isParenthesisNode(node)) return true;
  if (isOperatorNode(node)) return OPERATORS.has(node.fn);
  if (isFunctionNode(node)) return isSymbolNode(node.fn) && FUNCTIONS.has(node.fn.name);
  return false;
}

function arithmetic(text: string, quantities: boolean) {
  const tokens = mathsTokens(text);
  return tokens
    .map((token, index) => {
      if (quantities) return unitName(token) ?? token;
      if (
        !/^[A-Za-z]{2,}$/u.test(token) ||
        CONSTANTS.has(token) ||
        FUNCTIONS.has(token) ||
        tokens[index + 1] === "("
      )
        return token;
      return Array.from(token).join("*");
    })
    .join(" ");
}

export function readSide(text: string, quantities = false): Side | null {
  if (text.trim() === "" || text.length > MAX_LINE) return null;
  let node: MathNode;
  try {
    node = parse(arithmetic(text, quantities));
  } catch {
    return null;
  }
  const nodes = node.filter(() => true);
  if (!nodes.every(allowed)) return null;
  const called = new Set(
    nodes.flatMap((item) => (isFunctionNode(item) && isSymbolNode(item.fn) ? [item.fn.name] : [])),
  );
  const names = nodes.flatMap((item) =>
    isSymbolNode(item) && !called.has(item.name) && !CONSTANTS.has(item.name) ? [item.name] : [],
  );
  return { text, node, names: [...new Set(names)] };
}

export function evaluate(side: Side, scope: Readonly<Record<string, number>>): number | null {
  try {
    const value: unknown = side.node.evaluate({ ...scope });
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

export const close = (a: number, b: number) =>
  Number.isSafeInteger(a) && Number.isSafeInteger(b)
    ? a === b
    : Math.abs(a - b) <= 16 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b));

export const DECIMAL = /^\s*[+-]?\d*\.(\d+)\s*$/u;

export function roundedClose(value: number, literal: string): boolean {
  const digits = DECIMAL.exec(literal)?.[1];
  if (!digits) return false;
  const decimals = digits.length;
  const target = Number(literal);
  return (
    Number.isFinite(target) &&
    Math.abs(value - target) <=
      0.5 * 10 ** -decimals + 4 * Number.EPSILON * Math.max(Math.abs(value), Math.abs(target))
  );
}

export function holds(step: Step, scope: Readonly<Record<string, number>>): boolean {
  const left = evaluate(step.left, scope);
  const right = evaluate(step.right, scope);
  if (left === null || right === null) return false;
  return comparison(step.relation, left, right, step.right);
}

export function comparison(relation: Relation, left: number, right: number, rounded: Side) {
  if (relation === "=") return close(left, right);
  if (relation === "≈") return roundedClose(left, rounded.text);
  if (relation === "<") return left < right;
  if (relation === ">") return left > right;
  if (relation === "<=") return left <= right || close(left, right);
  if (relation === ">=") return left >= right || close(left, right);
  return !close(left, right);
}

export type Recomputed =
  | { readonly kind: "ok" }
  | { readonly kind: "unreadable"; readonly detail: string }
  | { readonly kind: "wrong"; readonly detail: string };

const unreadable = (detail: string): Recomputed => ({ kind: "unreadable", detail });

type Parsed = { readonly steps: Step[] } | { readonly problem: Recomputed };

function readParts(parts: string[]) {
  const sides: Side[] = [];
  const relations: Relation[] = [];
  for (const [at, part] of parts.entries()) {
    if (at % 2 === 1) {
      if (!isRelation(part)) return null;
      relations.push(part);
    } else {
      const side = readSide(part);
      if (side === null) return null;
      sides.push(side);
    }
  }
  return { sides, relations };
}

export function stepsOf(lines: readonly string[]): Parsed {
  const steps: Step[] = [];
  for (const [index, { text, continues }] of expressionLines(lines).entries()) {
    const line = index + 1;
    const choice = /^([^=<>≈!±]+)=([^=<>≈!±]*)±([^=<>≈!±]+)$/u.exec(text);
    const equation = choice
      ? `((${choice[1]})-(${choice[2]?.trim() || "0"}))^2=(${choice[3]})^2`
      : text;
    const parts = equation.split(RELATION);
    if (parts.length < 3 && LEADING_RELATION.test(lines[index + 1] ?? "")) continue;
    if (parts.length < 3) return { problem: unreadable(`line ${line} is not an equation`) };
    const parsed = readParts(parts);
    if (!parsed) return { problem: unreadable(`line ${line} is not maths code can read`) };
    const { sides, relations } = parsed;
    relations.forEach((relation, at) => {
      const left = sides[at];
      const right = sides[at + 1];
      if (left !== undefined && right !== undefined)
        steps.push({
          line,
          continues: at > 0 || continues,
          left,
          relation,
          right,
        });
    });
  }
  return { steps };
}
