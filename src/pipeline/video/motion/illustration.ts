import { logic } from "./illustration-logic.ts";
import { nature } from "./illustration-nature.ts";
import { tools } from "./illustration-tools.ts";
import { travel } from "./illustration-travel.ts";
import {
  at,
  blue,
  coral,
  disc,
  fade,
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
import type { SceneIcon } from "./scene-schema.ts";

const drawings = { ...nature, ...tools, ...logic, ...travel } satisfies Record<
  SceneIcon,
  (t: number) => string
>;

function illustration(art: string, x: number, y: number, size: number) {
  return at(x, y, `<g stroke="${ink}" stroke-width="3.5">${art}</g>`, size / 200);
}

export function illustrate(icon: SceneIcon, t: number, x: number, y: number, size: number) {
  return illustration(drawings[icon](t), x, y, size);
}

function hourglass(t: number) {
  const remaining = Math.sqrt(1 - t);
  const x = 32 * remaining;
  const y = 49 * remaining + 4;
  const glass = "M-44 -60Q-45 -24 -10 -3V3Q-45 24 -44 60H44Q45 24 10 3V-3Q45 -24 44 -60Z";
  const rim = shape("M-50 -75H50Q61 -67 50 -59H-50Q-61 -67 -50 -75Z", coral);
  return (
    shape(glass, sky) +
    at(0, 0, shape(glass, white), 0.85) +
    fade(1 - t ** 8, line(`M0 -5V${y}`, gold, 3)) +
    `<g stroke="none">${shape(`M-${x} -${y}H${x}L0 0Z`, gold)}
      ${shape(`M-32 53H32L${x} ${y}Q0 ${y - 14 * t} -${x} ${y}Z`, gold)}</g>` +
    rim +
    turn(180, rim) +
    line("M-41 -69H3M-41 65H3", white, 4)
  );
}

function bulb(t: number) {
  const rays = repeat(7, (i) => turn(43 * i - 129, line(`M0 -63V-${67 + t * 15}`, gold, 7)));
  return at(
    0,
    -11,
    rays +
      shape("M-21 60C-21 42 -52 35 -52 0A52 52 0 0 1 52 0C52 35 21 42 21 60Z", gold) +
      line("M-10 60L-21 2L-8 12L0 2L8 12L21 2L10 60") +
      line("M-37 1Q-37 -24 -13 -34", white, 7) +
      disc(0, 74, 14, blue) +
      shape("M-23 56H23V75H-23Z", mint) +
      line("M-23 69L23 62"),
  );
}

export function recallArt(time: number, reveal: number) {
  const sand = fade(1 - reveal, turn(14 * reveal, hourglass(time)));
  const light = fade(reveal, at(0, 0, bulb(reveal), 0.63 + 0.37 * reveal));
  return illustration(sand + light, 267, 360, 375);
}
