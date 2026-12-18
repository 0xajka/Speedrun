import {
  at,
  coral,
  disc,
  ease,
  gold,
  ink,
  line,
  mint,
  repeat,
  shape,
  sky,
  turn,
  white,
} from "./motion-theme.ts";

function wheel(x: number, rotation: number) {
  return at(
    x,
    0,
    disc(0, 0, 12, ink) +
      disc(0, 0, 8, white) +
      turn(rotation, line("M-7 0H7M0-7V7", ink, 3)) +
      disc(0, 0, 4, ink),
  );
}

export function tram(x: number, y: number, travel: number) {
  const angle = (travel * 180) / (12 * Math.PI);
  const windows = repeat(5, (i) =>
    at(
      i * 29 - 69,
      -54,
      shape("M0 3Q0 0 3 0H20Q23 0 23 3V22H0Z", ink) +
        shape("M3 4H20V18H3Z", i === 2 ? white : sky) +
        line("M6 14L13 7", white, 2),
    ),
  );
  return at(
    x,
    y,
    line("M-21 -57L-5 -77L17 -57M-19 -77H16", ink, 4) +
      shape(
        "M-81 -9L-79 -47Q-78 -65 -62 -65H62Q78 -65 79 -47L81 -9Q81 -3 71 -3H-71Q-81 -3 -81 -9Z",
        ink,
      ) +
      shape("M-76 -8L-73 -46Q-72 -60 -61 -60H61Q72 -60 73 -46L76 -8Z", gold) +
      windows +
      line("M-73 -23H73", coral, 8) +
      line("M-15 -8V-31M15 -8V-31", ink, 4) +
      disc(-68, -15, 4, white) +
      disc(68, -15, 4, white) +
      wheel(-51, angle) +
      wheel(51, angle),
  );
}

function train(t: number) {
  const step = 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
  const x = -27 + 54 * step;
  const sleepers = repeat(11, (i) => line(`M${i * 16 - 80} 46v7`, ink, 4));
  return `<g stroke="none">${sleepers}${line("M-84 42H84", ink, 4)}${at(x, 31, tram(0, 0, (x + 27) / 0.72), 0.72)}</g>`;
}

function routes(t: number) {
  const arc = "M-70 24Q0 -138 70 24";
  const f = ease(t, 0, 1);
  const x = 140 * f - 70;
  const y = 24 - 324 * f * (1 - f);
  return (
    line(arc, ink, 14) +
    line(arc, mint, 7) +
    line("M-70 24H70", ink, 14) +
    line("M-70 24H70", coral, 7) +
    disc(-70, 24, 12, white) +
    disc(70, 24, 12, white) +
    disc(x, y, 9, gold) +
    disc(x, 24, 9, gold)
  );
}

export const travel = { train, routes };
