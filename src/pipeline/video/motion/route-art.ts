import { tram } from "./illustration-travel.ts";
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
  repeat,
  shade,
  shape,
  sky,
  turn,
  white,
} from "./motion-theme.ts";
import type { Scene } from "./scene-schema.ts";

type Actor = Extract<Scene, { kind: "route" }>["actor"];

function wheel(x: number, travel: number) {
  return at(
    x,
    -18,
    disc(0, 0, 18, ink) +
      disc(0, 0, 12, white) +
      turn(
        (travel * 180) / (Math.PI * 18),
        line("M-11 0H11M0-11V11", ink, 3) + line("M-8-13Q0-18 8-13", coral, 2.5),
      ) +
      disc(0, 0, 6, ink) +
      disc(0, 0, 2.5, gold),
  );
}

function reel(x: number, angle: number) {
  const holes = repeat(5, (i) => turn(i * 72, disc(0, -16, 6.5, ink)));
  return at(
    x,
    -149,
    disc(0, 0, 30, ink) +
      disc(0, 0, 25, white) +
      turn(angle, holes) +
      disc(0, 0, 7, ink) +
      disc(0, 0, 3, gold),
  );
}

function lens(angle: number) {
  const glass =
    disc(0, 0, 32, ink) +
    disc(0, 0, 27, sky) +
    turn(
      angle,
      repeat(6, (i) => turn(i * 60, line("M0-26L14-9", blue, 4))),
    ) +
    disc(0, 0, 18, ink) +
    disc(-6, -11, 6, white) +
    disc(6, 10, 3, mint);
  return (
    shape("M29-117H65L93-134V-66L65-83H29Z", ink) +
    shape("M65-111L87-124V-76L65-89Z", coral) +
    line("M69-108L85-117", white, 3) +
    line("M46-111V-89M55-111V-89", white, 4) +
    at(92, -100, `<g transform="scale(0.55 1.08)">${glass}</g>`)
  );
}

function camera(distance: number) {
  const body = "M-66-122Q-66-134-54-134H27Q39-134 39-122V-79Q39-66 27-66H-54Q-66-66-66-79Z";
  return (
    shape("M-61-114H-79L-95-123V-85L-79-94H-61Z", ink) +
    line("M-86-112V-96", sky, 5) +
    lens(distance * 0.6) +
    `<g stroke="${ink}" stroke-width="5">${shape(body, gold)}</g>` +
    shape("M-62-84H35V-78Q35-70 26-70H-53Q-62-70-62-78Z", shade) +
    line("M-53-111H-22M-53-101H-30M-53-91H-38", ink, 4) +
    disc(11, -98, 14, ink) +
    disc(11, -98, 9, coral) +
    disc(8, -101, 3, white) +
    reel(-45, distance * 0.42) +
    reel(17, distance * 0.42 + 24)
  );
}

function dolly(travel: number, distance: number) {
  return (
    line("M-64-39L-90-82H-107", ink, 8) +
    line("M-107-82H-95", coral, 4) +
    shape("M-29-70H21V-57H10V-46H28V-33H-37V-46H-20V-57H-29Z", ink) +
    line("M-12-53H2", sky, 7) +
    line("M-82-34H82", ink, 23) +
    line("M-82-34H82", coral, 13) +
    line("M-43-36H43", white, 3) +
    wheel(-60, travel) +
    wheel(60, travel) +
    camera(distance)
  );
}

function ball(travel: number) {
  return at(
    0,
    -53,
    disc(0, 0, 53, ink) +
      disc(0, 0, 47, coral) +
      turn((travel * 180) / (Math.PI * 53), shape("M-45 0A45 45 0 0 0 45 0Q0 50-45 0Z", shade)) +
      line("M-32-12Q-26-27-10-32", white, 7) +
      disc(3, -34, 3, white),
  );
}

function actorArt(actor: Actor, travel: number, distance: number) {
  switch (actor) {
    case "dolly":
      return dolly(travel, distance);
    case "train":
      return at(0, -18, tram(0, 0, travel / 1.5), 1.5);
    case "dot":
      return ball(travel);
  }
}

function streaks(actor: Actor, step: number) {
  const amount = ease(Math.abs(step), 0, 120);
  const x = actor === "dot" ? 73 : 140;
  const y = actor === "dot" ? -50 : -80;
  return fade(
    amount,
    at(
      -Math.sign(step) * x,
      y,
      `<g transform="scale(${-Math.sign(step) * amount} 1)">` +
        line("M0-22H60M23 0H100M0 22H43", ink, 4) +
        line("M0 0H10M54 22H63", coral, 4) +
        "</g>",
    ),
  );
}

export function railway(actor: Actor, x: number, travel: number, distance: number, step: number) {
  const track = actor === "dot" ? "" : repeat(45, (i) => line(`M${-550 + i * 25} 6v6`, ink, 7));
  return at(
    640,
    356,
    track +
      line("M-571 3H571", ink, 7) +
      at(
        x - 640,
        0,
        fade(0.18, `<ellipse rx="${actor === "dot" ? 57 : 98}" ry="9" fill="${ink}"/>`) +
          streaks(actor, step) +
          actorArt(actor, travel, distance),
      ),
  );
}
