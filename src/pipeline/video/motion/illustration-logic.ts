import {
  at,
  blue,
  coral,
  disc,
  ease,
  fade,
  gold,
  ink,
  line,
  mint,
  phase,
  repeat,
  shade,
  shape,
  turn,
  violet,
  white,
} from "./motion-theme.ts";

function block(width: number, height: number, depth: number, color: string) {
  const rise = depth * 0.64;
  const outline = `M0 0v-${height}l${depth} -${rise}h${width}v${height}l-${depth} ${rise}Z`;
  return (
    at(3, 4, shape(outline, ink)) +
    shape(outline, color) +
    shape(`M0 -${height}l${depth} -${rise}h${width}l-${depth} ${rise}Z`, white) +
    shape(`M${width} 0v-${height}l${depth} -${rise}v${height}Z`, shade)
  );
}

function array(t: number) {
  const pointer = 2 * ease(t, 0.08, 0.92);
  const cells = repeat(3, (i) => {
    const active = Math.max(0, 1 - Math.abs(i - pointer));
    const x = (i - 1) * 57 - 28;
    const y = 29 - 22 * active;
    const cell =
      block(36, 55, 17, mint) +
      fade(active, shape("M0 0V-55H36V0Z", gold)) +
      disc(18, -26, 6, white);
    return at(x, y, cell);
  });
  return cells + at(-67 + 57 * pointer, 38, shape("M0 0L18 24H8V40H-8V24H-18Z", coral));
}

function bars(t: number) {
  const bar = (i: number, height: number, color: string) => {
    const grow = ease(t, i * 0.18, 0.62 + i * 0.18);
    return at(-79 + i * 55, 57, block(33, height * (0.3 + 0.7 * grow), 14, color));
  };
  return line("M-88 65H88", ink, 5) + bar(0, 48, mint) + bar(1, 82, violet) + bar(2, 126, gold);
}

function cube(t: number) {
  const shift = 12 * Math.sin(t * Math.PI);
  const side = "M0 0L-62 -32V38L0 73Z";
  return turn(
    -9 + 9 * ease(t),
    at(-shift, shift * 0.4, shape(side, mint) + line("M-50 -12V28L-37 35", white, 5)) +
      at(
        shift,
        shift * 0.4,
        shape("M0 0L62 -32V38L0 73Z", blue) + shape("M0 0L62 -32V38L0 73Z", shade),
      ) +
      at(0, -shift, shape("M0 0L-62 -32L0 -66L62 -32Z", gold) + line("M-37 -33L-4 -51", white, 5)),
  );
}

function stack(t: number) {
  const sheet = (y: number, color: string) =>
    at(
      0,
      y,
      shape("M-70 0V10L0 43L70 10V0Z", ink) +
        shape("M-70 0L0 -32L70 0L0 33Z", color) +
        line("M-45 0L-3 -19", white, 4),
    );
  return (
    sheet(39 - 18 * ease(t, 0, 0.75), blue) +
    sheet(0, mint) +
    sheet(-47 + 26 * ease(t, 0.24, 1), gold)
  );
}

function code(t: number) {
  const apart = 10 * ease(t, 0.08, 0.62);
  const bracket = shape("M-12 -47L-58 -8V9L-12 48V21L-37 0L-12 -20Z", mint);
  const glyphs =
    at(-17 - apart, 0, bracket) +
    at(17 + apart, 0, turn(180, bracket)) +
    turn(8 + 15 * ease(t), shape("M-9 -65H9V65H-9Z", gold));
  return at(3, 6, `<g stroke-width="5">${glyphs}</g>`) + glyphs;
}

function arrow(t: number) {
  const length = -5 + 39 * ease(t);
  const bend = `M-83 57Q-68 -22 ${length} -29v-27l53 46 -53 42V8Q-42 8 -83 57Z`;
  return (
    at(2, 7, shape(bend, ink)) +
    shape(bend, coral) +
    line(`M-54 13Q-31 -15 ${length + 6} -18`, white, 5)
  );
}

function target(t: number) {
  const distance = 27 * (1 - ease(t, 0.05, 0.84));
  return (
    disc(-6, 6, 73, ink) +
    disc(-10, 0, 73, white) +
    disc(-10, 0, 57, coral) +
    disc(-10, 0, 39, white) +
    disc(-10, 0, 21, coral) +
    at(
      -8 + distance,
      3 + 0.5 * distance,
      shape("M0 0L12 63L26 45L43 66L56 55L38 34L59 26Z", gold) + line("M10 14L16 39", white, 4),
    )
  );
}

function path(t: number) {
  const first = Math.hypot(36, 79);
  const second = first + Math.hypot(50, 58);
  const last = second + Math.hypot(48, 75);
  const distance = last * phase(t);
  const route = "M-64 48L-28 -31L22 27L70 -48";
  return (
    line("M-28 -31L12 -67M22 27L67 62", ink, 5) +
    disc(12, -67, 12, white) +
    disc(67, 62, 12, white) +
    line(route, ink, 13) +
    `<g stroke-dasharray="${distance} 300">${line(route, gold, 6)}</g>` +
    disc(-64, 48, 17, mint) +
    disc(-28, -31, 13, distance >= first ? gold : white) +
    disc(22, 27, 13, distance >= second ? gold : white) +
    disc(70, -48, 17, distance >= last - 12 ? coral : white)
  );
}

function network(t: number) {
  const points = [
    [-53, -43],
    [41, -58],
    [70, 21],
    [7, 68],
    [-68, 29],
  ] as const;
  const branches = points.map(([x, y], i) => {
    const signal = ease(t, i * 0.12, i * 0.12 + 0.5);
    const branch = `M0 0L${x} ${y}`;
    return (
      line(branch, ink, 9) +
      line(`M0 0L${signal * x} ${signal * y}`, gold, 3.5) +
      disc(x, y, 13 + 4 * signal, signal > 0.85 ? mint : white)
    );
  });
  return (
    line("M-53 -43L41 -58L70 21L7 68L-68 29Z") +
    branches.join("") +
    disc(0, 0, 23, coral) +
    disc(0, 0, 10, gold)
  );
}

export const logic = { array, bars, cube, stack, code, arrow, target, path, network };
