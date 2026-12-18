import { atomicSymbols, particleRows, placeParticle } from "./atomic-symbols.ts";
import type { DiagramSymbol } from "./diagram-symbol-schema.ts";
import { disc, line, repeat } from "./motion-theme.ts";

const ink = "#191918";
const white = "#fff";
const stroke = (path: string, color = ink, width = 7) => line(path, color, width);
const solid = (path: string, fill = white) =>
  `<path d="${path}" fill="${fill}" stroke="${ink}" stroke-width="7"/>`;
const circle = (x: number, y: number, r: number, fill = white) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${ink}" stroke-width="7"/>`;
function waves(color: string) {
  return stroke("M39-26Q62 0 39 26M56-44Q94 0 56 44", color);
}

function person(x: number, y: number, color: string) {
  return circle(x, y - 21, 19) + solid(`M${x - 29} ${y + 36}v-4a29 29 0 1 1 58 0v4Z`, color);
}
function cube(x: number, y: number, color: string) {
  return (
    solid(`M${x} ${y - 32}l30 16v33l-30 16-30-16v-33Z`) +
    solid(`M${x} ${y + 33}v-33l30-16v33Z`, color) +
    stroke(`M${x - 30} ${y - 16}l30 16`)
  );
}

const symbols: Record<Extract<DiagramSymbol, string>, (accent: string) => string> = {
  ...atomicSymbols,
  waterDrop: () =>
    solid("M0-77C-13-43-54-5-54 23a54 54 0 0 0 108 0C54-5 13-43 0-77Z", "#8FCAEF") +
    stroke("M-31 15Q-35 37-13 47", white, 9),
  voice: (c) =>
    solid("M-76-20H-46L11-62V62L-46 20H-76Z") + solid("M-76-20H-46V20H-76Z", c) + waves(c),
  ear: (c) =>
    stroke(
      "M-36-25a50 50 0 1 1 92 26C40 29 29 26 25 50A28 28 0 0 1-31 50M-15-25a28 28 0 1 1 49 19L11 22M-17-11q31 0 16 30",
    ) + stroke("M-65-7Q-48 8-65 23M-80-23Q-46 8-80 39", c),
  thought: (c) =>
    solid(
      "M-54 30C-88 18-86-29-58-37C-57-68-18-79 4-58C23-78 65-69 60-34C91-25 84 29 53 31C43 57 8 53-2 37C-18 48-45 52-54 30Z",
    ) +
    circle(-40, 61, 9) +
    disc(-63, 77, 6, ink) +
    repeat(3, (i) => disc(31 * i - 31, -10, 8, c)),
  clock: (c) =>
    circle(0, 0, 71) +
    stroke("M0-41V0L34 18", c, 10) +
    disc(0, 0, 7, ink) +
    stroke("M0-61v5M0 56v5M-61 0h5M56 0h5"),
  list: (c) =>
    solid("M-59-64H59V74H-59Z") +
    solid("M-27-74H27V-51H-27Z", c) +
    repeat(
      3,
      (i) =>
        stroke(`M-36 ${i * 33 - 25}l6 6 11-12`, c, 6) + stroke(`M-2 ${i * 33 - 25}h36`, ink, 6),
    ),
  speech: (c) =>
    solid(
      "M-55-57H55Q79-57 79-32V18Q79 42 55 42H-12L-49 72L-43 42H-55Q-79 42-79 18V-32Q-79-57-55-57Z",
    ) + repeat(3, (i) => disc(32 * i - 32, -8, 8, c)),
  boxes: (c) => cube(0, -38, c) + cube(-35, 19, c) + cube(35, 19, c),
  book: (c) =>
    solid("M-72-54Q-27-67 0-43Q27-67 72-54V51Q29 38 0 63Q-29 38-72 51Z") +
    stroke("M0-43V62") +
    repeat(3, (i) => stroke(`M-52 ${i * 20 - 31}q17-3 30 4M22 ${i * 20 - 27}q13-7 30-4`, c, 5)),
  money: (c) =>
    solid("M-79-39H79V39H-79Z") +
    circle(0, 0, 25, c) +
    disc(-51, 0, 6, ink) +
    disc(51, 0, 6, ink) +
    stroke("M-69 56H69"),
  group: (c) => person(-46, -22, white) + person(46, -22, white) + person(0, 28, c),
  balance: (c) =>
    stroke("M0-64V64M-61-42H61M-34 64H34") +
    circle(0, -42, 8, c) +
    stroke("M-81 15l26-57 26 57M29 15l26-57 26 57", ink, 5) +
    solid("M-83 15h56q-28 49-56 0ZM27 15h56q-28 49-56 0Z", c),
  map: (c) =>
    solid("M-73-52l48-12 50 18 48-12V52l-48 12-50-18-48 12Z") +
    stroke("M-25-64V46M25-46V64") +
    stroke("M-54 24L-8-16 25 8 52-17", c, 10),
  train: (c) =>
    stroke("M-25 43L-52 76M25 43L52 76M-43 64H43") +
    solid("M-56-42Q-56-73-25-73H25Q56-73 56-42V25Q56 46 35 46H-35Q-56 46-56 25Z") +
    solid("M-40-42H40V-5H-40Z", c) +
    disc(-28, 20, 8, ink) +
    disc(28, 20, 8, ink) +
    stroke("M0-40V-6"),
  bag: (c) => solid("M-58-35H58L69 71H-69Z") + stroke("M-26-19V-50a26 26 0 0 1 52 0v31", c, 10),
  apple: (c) =>
    solid("M0-35C-55-67-89 4-44 61Q-28 79 0 68Q28 79 44 61C89 4 55-67 0-35Z") +
    stroke("M0-35Q0-64-19-78") +
    solid("M8-44Q8-77 49-77Q48-46 8-44Z", c) +
    stroke("M-38-10q-11 13-5 34", c),
  eye: (c) =>
    solid("M-82 0Q0-98 82 0Q0 98-82 0Z") +
    circle(0, 0, 32, c) +
    disc(0, 0, 14, ink) +
    disc(-8, -8, 5, white),
  building: (c) =>
    solid("M-78-29L0-72L78-29Z") +
    stroke("M-74 52H74M-82 69H82") +
    repeat(4, (i) => solid(`M${-61 + i * 36}-10h14v45h-14Z`, c)),
  pin: (c) => solid("M0 77Q-56 12-56-18a56 56 0 1 1 112 0Q56 12 0 77Z") + circle(0, -18, 23, c),
  choice: (c) =>
    stroke("M0 74V5L-59-51M0 5L59-51M-59-13V-51H-21") + stroke("M0 5L59-51M21-51H59V-13", c, 9),
  order: (c) => stroke("M-68-25H68L40-53M68-25L40 3") + stroke("M68 31H-68L-40 59M-68 31L-40 3", c),
};

export function diagramSymbol(symbol: DiagramSymbol, accent: string, other?: DiagramSymbol) {
  if (typeof symbol === "string") return symbols[symbol](accent);
  return "particle" in symbol ? placeParticle(symbol) : particleRows(symbol, other);
}
