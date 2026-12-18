import type { DiagramSymbol } from "./diagram-symbol-schema.ts";
import { at, disc, line, repeat } from "./motion-theme.ts";

const dark = "#172F40";
const red = "#CB4327";
const blue = "#1461B7";
const white = "#FFFFFF";

const proton = () => disc(0, 0, 50, red) + line("M-21 0h42M0-21v42", white, 10);
const neutron = () => disc(0, 0, 50, "#526676") + disc(0, 0, 44, "#D7E0E6");
const electron = () => disc(0, 0, 50, blue) + line("M-21 0h42", white, 10);

const cloud = repeat(420, (index) => {
  const t = index / 420;
  const angle = index * Math.PI * (3 - Math.sqrt(5));
  const r = 86 * t ** 0.72;
  const x = Math.round(Math.cos(angle) * r);
  const y = Math.round(Math.sin(angle) * r);
  const opacity = (77 - Math.floor(t * 69)) / 100;
  return `<circle cx="${x}" cy="${y}" r="2.8" fill="${blue}" fill-opacity="${opacity}"/>`;
});

function pointer(x: number, y: number) {
  const stem = `M136-61H92L${x} ${y}`;
  return line(stem, white, 11) + line(stem, dark, 4) + disc(x, y, 9, white) + disc(x, y, 5, dark);
}

const atom = () => cloud + disc(0, 0, 16, white) + disc(0, 0, 12, dark);

function matter() {
  return repeat(5, (row) =>
    repeat(7, (col) => {
      const x = (col - 3) * 34 + (row % 2) * 17 - 8;
      const y = (row - 2) * 30;
      return col === 3 && row === 2
        ? disc(x, y, 15, dark) + disc(x, y, 10, "#91BFEF")
        : disc(x, y, 15, "#91BFEF");
    }),
  );
}

export const atomicSymbols = {
  matter,
  atom,
  nucleus: () => atom() + pointer(0, 0),
  electronCloud: () => atom() + pointer(44, -21),
  proton,
  neutron,
  electron,
};

type Counts = Extract<DiagramSymbol, { protons: number }>;

export function placeParticle({
  particle,
  misplaced,
}: Extract<DiagramSymbol, { particle: string }>) {
  const outside = (particle === "electron") !== misplaced;
  const x = outside ? 51 : 0;
  const y = outside ? -24 : 0;
  const mark = atomicSymbols[particle]();
  const error = line("M-9-9L9 9M-9 9L9-9", red, 5);
  return (
    (outside ? atom() : cloud) +
    disc(x, y, 24, white) +
    at(x, y, mark, 0.4) +
    (misplaced ? at(x + 32, y - 25, disc(0, 0, 17, white) + error) : "")
  );
}

function width(counts: Counts) {
  return Math.max(counts.protons, "neutrons" in counts ? counts.neutrons : counts.electrons);
}

export function particleRows(counts: Counts, other?: DiagramSymbol) {
  const nucleus = "neutrons" in counts;
  const lower = nucleus ? counts.neutrons : counts.electrons;
  const columns = Math.max(
    width(counts),
    typeof other === "object" && "protons" in other ? width(other) : 0,
  );
  const gap = Math.min(82, 396 / columns);
  const row = (count: number, y: number, mark: string) =>
    repeat(count, (i) => at((i - (columns - 1) / 2) * gap, y, mark, gap / 118));
  return row(counts.protons, -42, proton()) + row(lower, 42, nucleus ? neutron() : electron());
}
