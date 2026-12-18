import {
  isConstantNode,
  isOperatorNode,
  isParenthesisNode,
  isSymbolNode,
  isUnit,
  type MathNode,
  type Unit,
} from "mathjs";
import {
  close,
  comparison,
  DECIMAL,
  evaluate,
  holds,
  type Recomputed,
  type Relation,
  readSide,
  roundedClose,
  type Side,
  type Step,
  stepsOf,
} from "./equation.ts";
import { unitName } from "./units.ts";

const OK: Recomputed = { kind: "ok" };
const wrong = (detail: string): Recomputed => ({ kind: "wrong", detail });

const unknownsOf = (step: Step) => [...new Set([...step.left.names, ...step.right.names])];

function observe(step: Step, point: Readonly<Record<string, number>>) {
  const left = evaluate(step.left, point),
    right = evaluate(step.right, point);
  return left === null || right === null ? null : { left, right, residual: left - right };
}

function samplePoints(names: readonly string[], seed: string): Record<string, number>[] {
  let state = 2166136261;
  for (const letter of seed) state = Math.imul(state ^ letter.charCodeAt(0), 16777619);
  return Array.from({ length: 9 }, (_, row) =>
    Object.fromEntries(
      names.map((name, col) => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        const sign = row < 4 || (row >= 6 && (row + col) % 2 === 0) ? 1 : -1;
        return [name, sign * (0.25 + (12 * state) / 2 ** 32)];
      }),
    ),
  );
}

function scaleFactor(first: readonly number[], other: readonly number[]): number | null {
  const pivot = first.reduce(
    (best, value, index) => (Math.abs(value) > Math.abs(first[best] ?? 0) ? index : best),
    0,
  );
  const base = first[pivot] ?? 0;
  if (close(base, 0)) return null;
  const ratio = (other[pivot] ?? 0) / base;
  if (close(ratio, 0)) return null;
  const tolerance = 64 * Number.EPSILON * Math.max(...other.map(Math.abs));
  return first.every(
    (value, index) => Math.abs(value * ratio - (other[index] ?? Number.NaN)) <= tolerance,
  )
    ? ratio
    : null;
}

interface Solved {
  readonly name: string;
  readonly value: Side;
}

function solvedFor(step: Step): Solved | null {
  if (step.relation !== "=" && step.relation !== "≈") return null;
  for (const [side, value] of [
    [step.left, step.right],
    [step.right, step.left],
  ] as const) {
    if (
      isSymbolNode(side.node) &&
      side.names.includes(side.node.name) &&
      !value.names.includes(side.node.name)
    )
      return { name: side.node.name, value };
  }
  return null;
}

function degree(node: MathNode, name: string): number {
  if (isSymbolNode(node)) return Number(node.name === name);
  if (isConstantNode(node)) return 0;
  if (isParenthesisNode(node)) return degree(node.content, name);
  if (!isOperatorNode(node))
    return node.filter((item) => isSymbolNode(item) && item.name === name).length ? Infinity : 0;
  const degrees = node.args.map((arg) => degree(arg, name));
  if (node.fn === "multiply") return degrees.reduce((sum, d) => sum + d, 0);
  if (node.fn === "divide") return degrees[1] === 0 ? (degrees[0] ?? 0) : Infinity;
  if (node.fn === "pow" && degrees.some((d) => d > 0)) return Infinity;
  return Math.max(...degrees);
}

function followsSolution(first: Step, next: Step) {
  const solved = solvedFor(next);
  if (
    !solved ||
    first.relation !== "=" ||
    Math.max(degree(first.left.node, solved.name), degree(first.right.node, solved.name)) !== 1
  )
    return false;
  const others = [...new Set([...unknownsOf(first), ...unknownsOf(next)])].filter(
    (n) => n !== solved.name,
  );
  return samplePoints(others.sort(), first.left.text + next.right.text).every((point) => {
    const residual = (x: number) => observe(first, { ...point, [solved.name]: x })?.residual;
    const intercept = residual(0),
      atOne = residual(1);
    if (intercept === undefined || atOne === undefined || close(atOne, intercept)) return false;
    const root = -intercept / (atOne - intercept);
    return next.relation === "≈"
      ? roundedClose(root, solved.value.text)
      : holds(next, { ...point, [solved.name]: root });
  });
}

const FLIPPED: Record<Relation, Relation> = {
  "<": ">",
  ">": "<",
  "<=": ">=",
  ">=": "<=",
  "=": "=",
  "!=": "!=",
  "≈": "≈",
};

function equationsAgree(first: Step, next: Step): boolean {
  const names = [...new Set([...unknownsOf(first), ...unknownsOf(next)])].sort();
  const points = samplePoints(names, first.left.text + next.right.text);
  const shared = points.flatMap((point) => {
    const a = observe(first, point),
      b = observe(next, point);
    return a && b ? [{ a: a.residual, b: b.residual }] : [];
  });
  if (shared.length < 3) return false;
  const scale = scaleFactor(
    shared.map((row) => row.a),
    shared.map((row) => row.b),
  );
  if (scale !== null && next.relation === (scale < 0 ? FLIPPED[first.relation] : first.relation))
    return true;
  return followsSolution(first, next) || (first.relation === "=" && followsSolution(next, first));
}

function unitMarker(text: string): "explicit" | "ambiguous" | undefined {
  let marker: "ambiguous" | undefined;
  for (const [, space, name] of text.matchAll(/(?<=[\d)])(\s*)([A-Za-z]+)\b/gu)) {
    if (!name || !unitName(name)) continue;
    if (space || name.length > 1) return "explicit";
    marker = "ambiguous";
  }
  return marker;
}

function quantity(side: Side, marked: boolean): Unit | number | null | undefined {
  const measure = marked ? readSide(side.text, true) : side;
  if (!measure || measure.names.some((name) => !marked || !unitName(name))) return undefined;
  try {
    const value: unknown = measure.node.evaluate();
    return isUnit(value) || (typeof value === "number" && Number.isFinite(value)) ? value : null;
  } catch {
    return null;
  }
}

type StepKind = "unconditional" | "constraint" | "wrong";

function compareUnits(step: Step, left: Unit, right: Unit): StepKind {
  if (!left.equalBase(right)) return "wrong";
  if (step.relation === "≈") {
    const literal = /^\s*([+-]?\d*\.\d+)\s*[a-zA-Z]/u.exec(step.right.text)?.[1];
    const units = right.formatUnits();
    return literal &&
      close(right.toNumber(units), Number(literal)) &&
      roundedClose(left.toNumber(units), literal)
      ? "unconditional"
      : "wrong";
  }
  return comparison(step.relation, left.toSI().toNumber(), right.toSI().toNumber(), step.right)
    ? "unconditional"
    : "wrong";
}

function compareQuantities(step: Step): StepKind | undefined {
  const a = unitMarker(step.left.text);
  const b = unitMarker(step.right.text);
  if (a !== "explicit" && b !== "explicit" && !(a && b)) return undefined;
  const left = quantity(step.left, a !== undefined);
  const right = quantity(step.right, b !== undefined);
  if (left === null || right === null) return "wrong";
  if (left === undefined || right === undefined) return undefined;
  if (isUnit(left) && isUnit(right)) return compareUnits(step, left, right);
  if (typeof left !== "number" || typeof right !== "number") return "wrong";
  return comparison(step.relation, left, right, step.right) ? "unconditional" : "wrong";
}

function classify(step: Step): StepKind {
  const measured = compareQuantities(step);
  if (measured !== undefined) return measured;
  const samples = samplePoints(unknownsOf(step), step.left.text + step.right.text).flatMap(
    (point) => observe(step, point) ?? [],
  );
  const first = samples[0];
  if (samples.length < 3 || !first) return "wrong";
  if (step.relation === "≈" && !DECIMAL.test(step.right.text)) return "wrong";
  const holdsEverywhere = samples.every(({ left, right }) =>
    comparison(step.relation, left, right, step.right),
  );
  if (step.relation === "=" && holdsEverywhere) return "unconditional";
  const magnitude = Math.max(
    ...samples.map(({ left, right }) => Math.max(Math.abs(left), Math.abs(right))),
  );
  const constant = samples.every(
    (sample) => Math.abs(sample.residual - first.residual) <= 16 * Number.EPSILON * magnitude,
  );
  if (!constant) return "constraint";
  return holdsEverywhere ? "unconditional" : "wrong";
}

function unestablishedChain(step: Step, next: Step | undefined) {
  return next?.continues && step.left.names.some((name) => step.right.names.includes(name));
}

interface CheckedStep {
  readonly step: Step;
  readonly unconditional: boolean;
}

function transitionProblem(previous: CheckedStep, step: Step, constant: boolean) {
  if (constant !== previous.unconditional) return `line ${step.line} changes the equation`;
  if (!constant && !equationsAgree(previous.step, step)) {
    return `line ${step.line} does not follow from line ${previous.step.line}`;
  }
  return null;
}

export function recompute(lines: readonly string[]): Recomputed {
  const parsed = stepsOf(lines);
  if ("problem" in parsed) return parsed.problem;
  let previous: CheckedStep | undefined;
  for (const [index, step] of parsed.steps.entries()) {
    const kind = classify(step);
    const constant = kind === "unconditional";
    if (kind === "wrong") {
      const shown = `${step.left.text.trim()} ${step.relation} ${step.right.text.trim()}`;
      return wrong(`line ${step.line} does not compute: ${shown}`);
    }
    if (!previous && !constant && unestablishedChain(step, parsed.steps[index + 1])) {
      return wrong(`line ${step.line} does not establish the starting equality of the chain`);
    }
    if (previous && step.continues && constant) continue;
    const problem = previous && transitionProblem(previous, step, constant);
    if (problem) return wrong(problem);
    previous = { step, unconditional: constant };
  }
  return OK;
}
