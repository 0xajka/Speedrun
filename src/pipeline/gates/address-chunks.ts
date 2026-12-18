import { lowercase } from "@raoh/notation-199x";
import {
  CJK_STOPS,
  type Glyph,
  glyphOf,
  IDN_TLDS,
  IDNA_DOTS,
  INERT,
  type Meter,
  sameScript,
} from "./address-text.ts";

interface Cell {
  readonly c: string;
  readonly at: number;
  readonly glyph: Glyph;
  run: boolean;
}

export interface Piece {
  readonly from: number;
  readonly to: number;
  readonly run: boolean;
}

export interface Chunk {
  readonly from: number;
  readonly to: number;
  readonly pieces: readonly Piece[];
  readonly cjkLead: boolean;
}

export interface Scan {
  readonly cells: readonly Cell[];
  readonly meter: Meter;
}

export interface Group {
  readonly start: number;
  readonly end: number;
  readonly plain: boolean;
  readonly candidate: boolean;
  readonly structuralDots: readonly number[];
}

export const CLOSERS = new Set([..."\"')]}>`’”»›」』）］｝》〉】〕"]);

export const OPENING = new Set([..."([{<«‹「『（［｛《〈【〔„‚"]);

export const STOPS = new Set([..."!?…:;,·"]);

export const CJK_TERMINALS = new Set([..."。．｡？！：、，；…‥」』）】》〉〕”’"]);

export const DOT = ["d", "o", "t"];

export const WILDCARD = "\u{10FFFF}";

export const ASCII_DOT_WORD = /^[([{<"'`]*d[o0]t[)\]}>"'`]*$/i;

export function cellsOf(text: string, meter: Meter): Cell[] {
  const cells: Cell[] = [];
  let at = 0;
  for (const c of text) {
    meter.steps++;
    const glyph = glyphOf(c);
    cells.push({ c, at, glyph, run: glyph.run });
    at += c.length;
  }
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    if (!cell?.glyph.separatorLike) continue;
    const own = cell.glyph;
    const neighbours = [cells[i - 1]?.glyph, cells[i + 1]?.glyph].filter(
      (g): g is Glyph => g?.run === true && !g.separatorLike,
    );
    const alike = neighbours.every((g) => sameScript(g, own));
    const kept = own.letter ? neighbours.length > 0 && alike : alike;
    if (!kept || own.script === "Latin" || own.script === undefined) cell.run = false;
  }
  return cells;
}

export function textOf(scan: Scan, from: number, to: number): string {
  let text = "";
  for (let i = from; i < to; i++) {
    scan.meter.steps++;
    text += scan.cells[i]?.c ?? "";
  }
  return text;
}

function piecesOf(scan: Scan, from: number, to: number): Piece[] {
  const pieces: Piece[] = [];
  let start = from;
  for (let i = from; i <= to; i++) {
    scan.meter.steps++;
    const kind = scan.cells[start]?.run ?? false;
    if (i === to || (scan.cells[i]?.run ?? false) !== kind) {
      if (i > start) pieces.push({ from: start, to: i, run: kind });
      start = i;
    }
  }
  return pieces;
}

export function cjkOnly(scan: Scan, piece: Piece | undefined): boolean {
  if (!piece?.run) return false;
  for (let i = piece.from; i < piece.to; i++) {
    scan.meter.steps++;
    if (!scan.cells[i]?.glyph.cjk) return false;
  }
  return true;
}

function cjkBoundary(scan: Scan, left: Piece | undefined, gap: Piece, right: Piece | undefined) {
  if (!right || !cjkOnly(scan, left) || !cjkOnly(scan, right)) return false;
  let dot = false;
  for (let i = gap.from; i < gap.to; i++) {
    scan.meter.steps++;
    const c = scan.cells[i]?.c ?? "";
    if (!CJK_STOPS.has(c) && !INERT.has(c)) return false;
    if (IDNA_DOTS.has(c)) dot = true;
  }
  return !(dot && IDN_TLDS.has(lowercase(textOf(scan, right.from, right.to))));
}

function scriptSwitch(cells: readonly Cell[], at: number): boolean {
  const left = cells[at - 1];
  const right = cells[at];
  if (!left?.run || !right?.run) return false;
  const settled = (cell: Cell, next: Cell | undefined) =>
    cell.glyph.cjk && next?.glyph.cjk === true;
  if (left.glyph.cjk && right.glyph.ascii) return settled(left, cells[at - 2]);
  if (left.glyph.ascii && right.glyph.cjk) return settled(right, cells[at + 1]);
  return false;
}

export function chunksOf(scan: Scan): Chunk[] {
  const { cells, meter } = scan;
  const chunks: Chunk[] = [];
  let i = 0;
  while (i < cells.length) {
    meter.steps++;
    if (cells[i]?.glyph.space) {
      i++;
      continue;
    }
    let end = i;
    const cjkLead = scriptSwitch(cells, i);
    while (end < cells.length && !cells[end]?.glyph.space) {
      meter.steps++;
      end++;
      if (scriptSwitch(cells, end)) break;
    }
    appendChunks(scan, i, end, chunks, cjkLead);

    i = end;
  }
  return chunks;
}

export function hasRun(scan: Scan, chunk: Chunk): boolean {
  for (const piece of chunk.pieces) {
    if (!piece.run) continue;
    for (let i = piece.from; i < piece.to; i++) {
      scan.meter.steps++;
      if (!scan.cells[i]?.glyph.separatorLike) return true;
    }
  }
  return false;
}

export function head(scan: Scan, chunk: Chunk): string {
  const first = chunk.pieces[0];
  return first && !first.run ? textOf(scan, first.from, first.to) : "";
}

export function tail(scan: Scan, chunk: Chunk): string {
  const last = chunk.pieces.at(-1);
  return last && !last.run ? textOf(scan, last.from, last.to) : "";
}

function appendChunks(scan: Scan, i: number, end: number, chunks: Chunk[], cjkLead: boolean) {
  const pieces = piecesOf(scan, i, end);
  let from = i;
  let kept: Piece[] = [];
  for (let p = 0; p < pieces.length; p++) {
    const piece = pieces[p];
    if (!piece) continue;
    if (!piece.run && cjkBoundary(scan, pieces[p - 1], piece, pieces[p + 1])) {
      if (kept.length) chunks.push({ from, to: piece.from, pieces: kept, cjkLead });
      kept = [];
      from = piece.to;
      continue;
    }
    kept.push(piece);
  }
  if (kept.length) chunks.push({ from, to: end, pieces: kept, cjkLead });
}
