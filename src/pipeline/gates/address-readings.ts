import ipaddr from "ipaddr.js";
import { hostsIn, stripWrappers, tokenize, type VisitHost } from "./address-hosts.ts";
import { ASCII_WRAPPERS, type Meter } from "./address-text.ts";
import type { Host, Token, Verdict } from "./address-tokens.ts";
import { decide, lower } from "./address-verdict.ts";

function schemeSpans(text: string, meter: Meter): { start: number; end: number; host: string }[] {
  if (!text.includes(":")) return [];
  const kept: number[] = [];
  let stripped = "";
  let at = 0;
  for (const c of text) {
    meter.steps++;
    if (!ASCII_WRAPPERS.has(c)) {
      for (let i = 0; i < c.length; i++) kept.push(at + i);
      stripped += c;
    }
    at += c.length;
  }
  const spans: { start: number; end: number; host: string }[] = [];
  const patterns = [
    /(?<![A-Za-z\d+.-])([A-Za-z][A-Za-z\d+.-]*):[/\\]+([^\s]*)/g,
    /\b(?:https?|hxxps?|ftps?|wss?|file)[ \t]*:[ \t]*[/\\]+([^\s]*)/gi,
  ];
  for (const pattern of patterns) {
    for (const m of stripped.matchAll(pattern)) {
      meter.steps += m[0].length;
      const start = kept[m.index] ?? 0;
      const end = (kept[m.index + m[0].length - 1] ?? start) + 1;
      spans.push({ start, end, host: (m.at(-1) ?? "").split(/[:/?#\\]/)[0] ?? "" });
    }
  }
  return spans;
}

const OPENERS = new Set([..."([{<\"'`"]);

const CLOSING = new Set([...")]}>\"'`"]);

function extend(text: string, start: number, end: number): [number, number] {
  let left = start;
  let right = end;
  while (left > 0 && OPENERS.has(text[left - 1] ?? "")) left--;
  while (right < text.length && CLOSING.has(text[right] ?? "")) right++;
  return [left, right];
}

function coverage(length: number, spans: readonly { start: number; end: number }[]): Uint8Array {
  const covered = new Uint8Array(length + 1);
  for (const span of spans) covered.fill(1, span.start, span.end);
  return covered;
}

export function evaluate(reading: Reading, found: Found, meter: Meter) {
  const { text, base, context } = reading;
  const add = (verdict: Verdict, token: string) => {
    if (verdict === "addresses" && !reading.downgrade) found.addresses.add(token);
    else if (!reading.refusalsOnly) found.ambiguous.add(token);
  };
  const excerpt = (start: number, end: number) => {
    const [left, right] = extend(text, start, end);
    return context.slice(base + left, base + right);
  };
  const schemes = schemeSpans(text, meter);
  for (const span of schemes) {
    const mathOnly = span.host.includes("·") && !span.host.includes(".");
    add(mathOnly ? "ambiguous" : "addresses", excerpt(span.start, span.end));
  }
  const covered = schemes.length ? coverage(text.length, schemes) : undefined;
  collectIpv6(text, meter, add, excerpt);

  const judge = hostJudge(reading, meter, add, excerpt);

  const tokens = tokenize(text, meter);
  hostsIn(
    text,
    tokens,
    meter,
    (start) => covered?.[start] === 1,
    () => false,
    judge((n) => n, false),
  );
  visitFusedHosts(text, tokens, meter, covered, judge);
}

function collectIpv6(text: string, meter: Meter, add: Add, excerpt: Excerpt) {
  const seam = text.replace(/[()[\]{}<>"'`]/g, " ");
  const lowered = text.includes(":") ? lower(seam) : "";
  const digits = lowered.replace(/o/g, "0").replace(/[l|i]/g, "1");
  for (const variant of lowered ? [lowered, digits] : []) {
    collectIpv6Variant(variant, lowered, meter, add, excerpt);
  }
}

function visitFusedHosts(
  text: string,
  tokens: Token[],
  meter: Meter,
  covered: Uint8Array | undefined,
  judge: Judge,
) {
  const fusionMarks = new Uint32Array(text.length + 2);
  let fusions = 0;
  for (let i = 1; i + 1 < tokens.length; i++) {
    const t = tokens[i];
    if (
      t?.kind === "mark" &&
      tokens[i - 1]?.kind === "label" &&
      tokens[i + 1]?.kind === "label" &&
      Array.from(t.text).every((c) => ASCII_WRAPPERS.has(c))
    ) {
      fusionMarks[t.start + 1] = 1;
      fusions++;
    }
  }
  if (!fusions) return;
  for (let i = 1; i < fusionMarks.length; i++)
    fusionMarks[i] = (fusionMarks[i] ?? 0) + (fusionMarks[i - 1] ?? 0);
  const map: number[] = [];
  let fused = "";
  let at = 0;
  for (const c of text) {
    meter.steps++;
    if (!ASCII_WRAPPERS.has(c)) {
      for (let i = 0; i < c.length; i++) map.push(at + i);
      fused += c;
    }
    at += c.length;
  }
  map.push(at);
  const fusedAt = (token: Token) => {
    const from = map[token.start] ?? 0;
    const to = map[token.end] ?? at;
    return (fusionMarks[to] ?? 0) - (fusionMarks[from + 1] ?? 0) > 0;
  };
  hostsIn(
    fused,
    tokenize(fused, meter),
    meter,
    (start) => covered?.[map[start] ?? 0] === 1,
    fusedAt,
    judge((n) => map[n] ?? at, true),
  );
}

function hostJudge(reading: Reading, meter: Meter, add: Add, excerpt: Excerpt): Judge {
  const { text, context, base } = reading;
  const judge =
    (toText: (n: number) => number, fusedOnly: boolean) =>
    (host: Host, start: number, end: number) => {
      if (fusedOnly && (!host.fused || host.labels.length < 2)) return;
      const s = toText(start);
      const e = toText(end - 1) + 1;
      const window = context.slice(Math.max(0, base + s - 90), base + s);
      const [left, right] = extend(text, s, e);
      const verdict = decide(
        host,
        lower(window),
        window,
        context.slice(base + e, base + e + 40),
        left < s || right > e,
      );
      if (!verdict) return;
      const raw = excerpt(s, e);
      meter.steps += raw.length;
      const display = host.labels.map((l) => l.text).join(".") + host.tail;
      const rebuilt = host.joins.some((j) => j !== "dot" && j !== "math");
      add(verdict, rebuilt && stripWrappers(raw) !== display ? `${raw} (${display})` : raw);
    };
  return judge;
}

type Add = (verdict: Verdict, token: string) => void;

type Excerpt = (start: number, end: number) => string;

type Judge = (toText: (n: number) => number, fusedOnly: boolean) => VisitHost;
function collectIpv6Variant(
  variant: string,
  lowered: string,
  meter: Meter,
  add: Add,
  excerpt: Excerpt,
) {
  for (const m of variant.matchAll(/[a-f\d:.]+/g)) {
    meter.steps += m[0].length;
    const ip = m[0].replace(/\.$/, "");
    const lookalike = variant !== lowered;
    if (
      ip.length <= 45 &&
      ip.includes(":") &&
      !/\w/.test(variant[m.index - 1] ?? "") &&
      !/\w/.test(variant[m.index + ip.length] ?? "") &&
      ipaddr.IPv6.isValid(ip) &&
      (!lookalike || lowered.slice(m.index, m.index + ip.length) !== ip)
    )
      add(lookalike ? "ambiguous" : "addresses", excerpt(m.index, m.index + ip.length));
  }
}

export interface Found {
  addresses: Set<string>;
  ambiguous: Set<string>;
}

interface Reading {
  readonly text: string;
  readonly base: number;
  readonly context: string;
  readonly downgrade: boolean;
  readonly refusalsOnly: boolean;
}
