import type { Meter } from "./address-text.ts";

export type Join = "dot" | "rebuilt" | "word" | "math" | "loose";

export type Kind = "label" | "space" | "mark";

export interface Token {
  readonly kind: Kind;
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export function followingGap(tokens: readonly Token[], i: number, meter: Meter) {
  const gap: Token[] = [];
  let j = i + 1;
  while (tokens[j] && tokens[j]?.kind !== "label") {
    meter.steps += tokens[j]?.text.length ?? 0;
    gap.push(tokens[j] as Token);
    j++;
    if (gap.length > 4) return;
  }
  return { gap, j };
}

export type Verdict = "addresses" | "ambiguous";

export interface Host {
  labels: Token[];
  joins: Join[];
  soft: boolean[];
  tail: string;
  fused: boolean;
}
