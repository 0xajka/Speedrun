import { addressGroups } from "./address-groups.ts";
import { evaluate, type Found } from "./address-readings.ts";
import { type Meter, projectAscii } from "./address-text.ts";

function markupReadings(
  source: string,
  meter: Meter,
): { seam: string; render: string | undefined } {
  if (!source.includes("<")) return { seam: source, render: undefined };
  const { nextGt, nextLt } = tagDelimiters(source, meter);

  const seam = Array.from({ length: source.length }, (_, i) => source[i] ?? "");
  const drop = new Array<boolean>(source.length).fill(false);
  let tags = false;
  for (let i = 0; i < source.length; i++) {
    meter.steps++;
    if (source[i] !== "<") continue;
    const k = tagNameEnd(source, i, meter);
    if (k === undefined) continue;

    const { attributes, close } = tagEnd(source, i, k, nextGt, nextLt);

    if (close < 0) {
      i = k - 1;
      continue;
    }
    tags = true;
    markTag(drop, seam, i, k, close, attributes);

    i = close;
  }
  if (!tags) return { seam: source, render: undefined };
  let render = "";
  for (let i = 0; i < source.length; i++) if (!drop[i]) render += source[i] ?? "";
  return { seam: seam.join(""), render };
}

const SEPARATOR_HINT = /[.:/\\@?#·∙⋅。．｡]|d[o0]t|\s|^\d{7,10}$/i;

function swapAt(text: string, offsets: ReadonlySet<number>, to: string): string {
  let out = "";
  let at = 0;
  for (const c of text) {
    out += offsets.has(at) ? to : c;
    at += c.length;
  }
  return out;
}

function scan(text: string, downgrade: boolean, found: Found, meter: Meter) {
  for (const group of addressGroups(text, meter)) {
    const span = text.slice(group.start, group.end);
    const reading = { base: group.start, context: text, downgrade, refusalsOnly: false };
    if (group.plain) {
      if (!SEPARATOR_HINT.test(span)) continue;
      if (!group.structuralDots.length) {
        evaluate({ ...reading, text: span }, found, meter);
        continue;
      }
      const offsets = new Set(group.structuralDots.map((n) => n - group.start));
      evaluate({ ...reading, text: swapAt(span, offsets, " ") }, found, meter);
      evaluate({ ...reading, text: swapAt(span, offsets, "."), downgrade: true }, found, meter);
      continue;
    }
    if (!group.candidate) continue;
    found.ambiguous.add(span);
    evaluate({ ...reading, text: projectAscii(span), refusalsOnly: true }, found, meter);
  }
}

export function classifyWebAddresses(source: string, meter: Meter = { steps: 0 }) {
  const found: Found = { addresses: new Set(), ambiguous: new Set() };
  const { seam, render } = markupReadings(source, meter);
  scan(seam, false, found, meter);
  if (render !== undefined) scan(render, true, found, meter);
  for (const address of found.addresses) found.ambiguous.delete(address);
  return { addresses: [...found.addresses], ambiguous: [...found.ambiguous] };
}

function tagEnd(source: string, i: number, k: number, nextGt: number[], nextLt: number[]) {
  let close = -1;
  let attributes = false;
  if (source[k] === ">") close = k;
  else if (source[k] === "/" && source[k + 1] === ">") close = k + 1;
  else if (/[ \t\n\r\f\v]/.test(source[k] ?? "")) {
    const gt = nextGt[k] ?? -1;
    const lt = nextLt[i + 1] ?? -1;
    if (gt >= 0 && (lt < 0 || gt < lt)) {
      close = gt;
      attributes = true;
    }
  }
  return { attributes, close };
}
function markTag(
  drop: boolean[],
  seam: string[],
  i: number,
  k: number,
  close: number,
  attributes: boolean,
) {
  for (let n = i; n <= close; n++) {
    drop[n] = true;
    if (!attributes || n < k || n === close) seam[n] = " ";
  }
}
function tagDelimiters(source: string, meter: Meter) {
  const nextGt: number[] = new Array(source.length + 1).fill(-1);
  const nextLt: number[] = new Array(source.length + 1).fill(-1);
  for (let i = source.length - 1; i >= 0; i--) {
    meter.steps++;
    nextGt[i] = source[i] === ">" ? i : (nextGt[i + 1] ?? -1);
    nextLt[i] = source[i] === "<" ? i : (nextLt[i + 1] ?? -1);
  }
  return { nextGt, nextLt };
}
function tagNameEnd(source: string, i: number, meter: Meter) {
  let j = i + 1;
  if (source[j] === "/") j++;
  if (!/[A-Za-z]/.test(source[j] ?? "")) return;
  let k = j + 1;
  while (k < source.length && /[A-Za-z\d:-]/.test(source[k] ?? "")) {
    meter.steps++;
    k++;
  }
  return k;
}
