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
  shape,
  sky,
  turn,
  white,
} from "./motion-theme.ts";

function book(t: number) {
  const angle = Math.PI * ease(t, 0.05, 0.95);
  const width = Math.cos(angle) * 66;
  const lift = -31 * Math.sin(angle);
  const page = `M0 -43Q${width * 0.5} ${-69 + lift} ${width} ${-61 + lift}v99Q${width * 0.45} ${32 + lift} 0 56Z`;
  return (
    shape("M-83 -42Q-34 -48 0 -29Q34 -48 83 -42V63Q37 56 0 72Q-37 56 -83 63Z", blue) +
    shape("M-73 -60Q-28 -64 0 -43Q28 -64 73 -60V42Q32 37 0 56Q-32 37 -73 42Z", white) +
    repeat(5, (i) =>
      at(0, i * 14, line("M-58 -37Q-37 -39 -17 -29M17 -29Q37 -39 58 -37", ink, 2.6)),
    ) +
    shape("M43 -58L58 -59V-15L51 -22L43 -16Z", coral) +
    shape(page, gold) +
    line("M0 -43V57", ink, 4)
  );
}

function clock(t: number) {
  const minutes = 46 * t;
  const ticks = repeat(12, (i) => turn(i * 30, line("M0 -56V-49", ink, i % 3 ? 2.5 : 5)));
  return (
    disc(4, 6, 76, ink) +
    disc(0, 0, 76, gold) +
    disc(0, 0, 64, white) +
    ticks +
    turn(-64 + minutes / 2, line("M0 0V-32", ink, 10)) +
    turn(-48 + minutes * 6, line("M0 8V-42", coral, 7)) +
    disc(0, 0, 9, mint)
  );
}

function lens(t: number) {
  const x = -18 + 15 * Math.sin(Math.PI * (t - 0.5));
  const spot = shape("M0 -16L15 0L0 16L-15 0Z", gold);
  return at(
    x,
    -14,
    shape("M31 44L43 31L83 70Q92 80 80 86Q74 89 68 83Z", coral) +
      line("M48 38L36 50", ink, 5) +
      line("M53 49L73 69", white, 4) +
      disc(0, 0, 58, mint) +
      disc(0, 0, 47, sky) +
      at((-18 - x) / 2, 1, spot, 1.08 + ease(t) * 0.5) +
      line("M-36 2A36 36 0 0 1 -2 -36", white, 6) +
      line("M30 15Q27 27 13 32", white, 4),
  );
}

function scale(t: number) {
  const angle = -15 * Math.cos(t * Math.PI * 2) * (1 - ease(t));
  const pan = (direction: number, fill: string) => {
    const radians = (angle * Math.PI) / 180;
    const x = direction * 58 * Math.cos(radians);
    const y = direction * 58 * Math.sin(radians) - 36;
    return at(
      x,
      y,
      line("M-27 59L0 0L27 59") +
        shape("M-30 59H30A32 32 0 0 1 -30 59Z", fill) +
        disc(0, 0, 6, white),
    );
  };
  return (
    shape("M-12 57L-5 -65H5L12 57Z", gold) +
    shape("M-37 69L-32 56H32L37 69Z", coral) +
    at(0, -36, turn(angle, line("M-61 0H61", ink, 8))) +
    pan(-1, mint) +
    pan(1, sky) +
    disc(0, -36, 11, white)
  );
}

function signal(t: number) {
  const waves = repeat(3, (i) => {
    const amplitude = 29 + i * 23 + 9 * t;
    const trace = `M${-amplitude} ${-amplitude}Q0 ${-1.86 * amplitude} ${amplitude} ${-amplitude}`;
    return fade(
      0.24 + 0.76 * ease(t, i * 0.28, 0.42 + i * 0.28),
      line(trace, ink, 14) + line(trace, i === 1 ? mint : gold, 7),
    );
  });
  return at(
    0,
    32,
    waves + shape("M-14 36L0 0L14 36Z", ink) + disc(0, 0, 17, coral) + disc(-4, -4, 5, white),
    0.94,
  );
}

function mail(t: number) {
  const open = ease(t, 0.03, 0.52);
  const tip = -43 + 62 * Math.cos(Math.PI * open);
  const flap = `M-76 -43L0 ${tip}L76 -43Z`;
  const top = -37 - 73 * ease(t, 0.38, 0.97);
  const letter =
    shape(`M-58 ${top}H58V42H-58Z`, white) +
    at(0, top, line("M-39 20H-10", coral, 6) + line("M-39 37H36M-39 51H23M-39 65H32", ink, 4));
  const pocket = "M-76 -43L0 16L76 -43V49H-76Z";
  return at(
    0,
    24 * open,
    at(3, 5, shape("M-76 -43H76V49H-76Z", ink)) +
      shape("M-76 -43H76V49H-76Z", blue) +
      (open > 0.5 ? shape(flap, blue) : "") +
      letter +
      shape(pocket, sky) +
      line("M-76 49L-20 1M76 49L20 1") +
      (open <= 0.5 ? shape(flap, mint) : "") +
      fade(1 - ease(open, 0, 0.3), disc(0, 10, 11, gold)),
  );
}

function filter(t: number) {
  const settle = ease(t, 0.08, 0.62);
  const square = shape("M-9 -9H9V9H-9Z", coral);
  const triangle = shape("M0 -11L10 9H-10Z", gold);
  return (
    shape("M-70 -35H70L14 31V54H-14V31Z", sky) +
    shape("M-70 -35H70L33 10H-33Z", white) +
    shape("M-77 -41H77V-29H-77Z", blue) +
    line("M-35 10H-16M16 10H35", ink, 6) +
    at(-43 + 20 * settle, -66 + 65 * settle, turn(24 * (1 - settle), square)) +
    at(46 - 23 * settle, -61 + 60 * settle, triangle) +
    disc(0, -79 + 155 * ease(t, 0.2, 0.98), 11, mint)
  );
}

function error(t: number) {
  const red = "#ff473d";
  const cross = "M-31 -31L31 31M31 -31L-31 31";
  const first = 62 * ease(t, 0, 0.51);
  const second = 62 * ease(t, 0.47, 0.94);
  return (
    disc(4, 6, 75, ink) +
    disc(0, 0, 75, red) +
    disc(0, 0, 60, white) +
    line(cross, ink, 27) +
    line(cross, "#ffb7a4", 20) +
    fade(ease(first, 0, 6), line(`M-31 -31l${first} ${first}`, red, 20)) +
    fade(ease(second, 0, 6), line(`M31 -31l-${second} ${second}`, red, 20))
  );
}

function inbox(t: number) {
  const arrival = ease(t, 0.05, 0.92);
  const letter =
    shape("M-52 -32H52V32H-52Z", white) +
    line("M-52 32L-12 0M52 32L12 0") +
    shape("M-52 -32L0 7L52 -32Z", gold) +
    disc(0, 2, 7, coral);
  return (
    shape("M-80 23L-60 -16H60L80 23Z", blue) +
    at(0, -48 + 46 * arrival, letter) +
    at(4, 5, shape("M-80 23H80V66H-80Z", ink)) +
    shape("M-80 23H-31L-20 38H20L31 23H80V66H-80Z", mint) +
    line("M-66 36H-47", white, 5)
  );
}

export const tools = { book, clock, lens, scale, signal, mail, filter, error, inbox };
