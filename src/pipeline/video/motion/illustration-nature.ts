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
  violet,
  white,
} from "./motion-theme.ts";

function sun(t: number) {
  const rays = repeat(12, (i) => {
    const length = (i % 2 ? 79 : 87) + 5 * Math.sin(Math.PI * (t * 2 + i / 6));
    return turn(i * 30, shape(`M-9 -63L0 -${length}L9 -63Z`, i % 2 ? coral : gold));
  });
  return (
    turn(22 * t, rays) +
    disc(0, 0, 56, coral) +
    disc(-4, -6, 48, gold) +
    line("M-40 -17Q-34 -37 -14 -41", white, 7) +
    disc(5, -41, 3, white)
  );
}

function cloud(t: number) {
  const drift = 20 * Math.sin(t * Math.PI);
  const billow =
    "M-51 37A32 32 0 0 1 -57 -26Q-50 -41 -33 -39C-21 -80 42 -77 46 -28C96 -32 98 37 54 37Z";
  return (
    at(
      0,
      -drift * 0.25,
      shape(billow, sky) +
        shape(
          "M-54 17C-87 14 -87 -21 -57 -26Q-50 -41 -33 -39C-21 -80 42 -77 46 -28C78 -31 86 8 58 14Q41 20 27 10Q10 29 -14 11Q-31 24 -50 14Z",
          white,
        ) +
        line("M-33 -39Q-22 -42 -14 -34M46 -28Q36 -27 31 -20"),
    ) +
    at(-18 + drift, 0, line("M-47 51H24Q44 51 35 66Q27 75 19 64", ink, 4)) +
    at(18 - drift, 0, line("M-60 68H-31M54 51H68"))
  );
}

function drop(t: number) {
  const height = 14 - 22 * ease(t);
  const radius = 38 + 43 * ease(t, 0.06, 0.96);
  return (
    `<ellipse cy="54" rx="${radius}" ry="${radius * 0.24}" fill="${white}"/>` +
    `<ellipse cy="54" rx="${radius * 0.64}" ry="${radius * 0.13}" fill="${sky}"/>` +
    at(
      0,
      -height,
      shape("M0 -76C9 -58 49 -17 49 7A49 49 0 0 1 -49 7C-49 -17 -9 -58 0 -76Z", sky) +
        shape("M-37 28Q6 58 31 8Q41 -11 13 -56C74 12 44 56 0 56Q-26 56 -37 28Z", blue) +
        line("M-32 4Q-32 -8 -14 -30", white, 8) +
        disc(-28, 21, 4, white),
    )
  );
}

function leaf(t: number) {
  const trace = 155 * ease(t);
  const vein = "M-68 75Q-21 16 47 -44";
  return turn(
    -8 + 10 * ease(t),
    shape("M-46 48C-100 -39 -12 -67 74 -70C69 24 34 94 -46 48Z", mint) +
      shape("M-46 48Q-16 6 57 -51Q35 53 -46 48Z", gold) +
      line("M-39 -3L-33 34L4 30M-9 -29L-5 5L28 1M19 -44L19 -20L41 -22") +
      line(vein, ink, 10) +
      `<g stroke-dasharray="${trace} 180">${line(vein, white, 4)}</g>` +
      line("M-42 -16Q-24 -45 22 -50", white, 5),
  );
}

function globe(t: number) {
  const axis = "M-69 -59A91 91 0 0 0 69 59";
  const meridians = repeat(5, (i) => {
    const x = 70 * Math.sin((((i + t * 1.45) % 5) * Math.PI) / 5 - Math.PI / 2);
    return line(`M0 -70A${Math.abs(x)} 70 0 0 ${x > 0 ? 1 : 0} 0 70`, ink, 3.1);
  });
  return (
    line(axis, ink, 6) +
    turn(
      23,
      line("M0 -88V88", ink, 6) +
        disc(0, 0, 70, sky) +
        meridians +
        line("M-70 0H70M-60 -36H60M-60 36H60", ink, 3) +
        line("M-42 -44Q-27 -60 -7 -61", white, 6),
    )
  );
}

function brain(t: number) {
  const cortex =
    "M-53 23C-79 24 -91 -2 -75 -18Q-80 -38 -57 -46Q-53 -64 -29 -61Q-10 -76 8 -64Q28 -72 42 -54Q62 -54 68 -34Q86 -25 81 -7Q91 14 67 24Q48 37 24 28Q9 46 -23 40Q-38 38 -39 24Z";
  const fold = "M-60 -25Q-41 -25 -39 -10Q-19 -14 -9 -2Q8 -13 25 -9Q46 -23 55 -12";
  return (
    shape("M-5 25Q16 48 21 76H43Q32 50 37 25Z", sky) +
    shape("M11 27C9 60 74 69 73 25Z", violet) +
    line("M26 33Q39 49 65 40M46 32Q57 37 70 34", ink, 2.5) +
    shape(cortex, coral) +
    shape(
      "M-47 16Q-14 0 1 8Q22 -4 42 -4C76 -6 76 21 53 26Q38 31 24 28Q9 46 -23 40Q-39 36 -38 22Z",
      "#ffad83",
    ) +
    line(
      "M-57 -46Q-45 -47 -39 -39M-29 -61Q-11 -54 -20 -31M8 -64Q-4 -50 5 -36Q-9 -27 -4 -17M42 -54Q29 -44 40 -29M68 -34Q50 -34 53 -11M81 -7Q65 -12 64 -1M-53 23Q-60 9 -49 1M-75 -18Q-68 -22 -60 -14M-16 40Q-13 19 6 21M24 28Q22 17 39 12",
    ) +
    line(fold, ink, 7) +
    `<g stroke-dasharray="${143 * ease(t)} 165">${line(fold, gold, 3)}</g>` +
    line("M-44 -50Q-36 -54 -31 -51M-4 -55Q1 -59 8 -57", white, 5)
  );
}

function neuron(t: number) {
  const pulse = ease(t, 0.08, 0.92);
  const dendrites =
    "M-28 -10L-38 -44L-61 -61M-38 -44L-35 -71M-38 0L-67 -21L-88 -19M-67 -21L-73 -40M-34 10L-66 28L-84 22M-66 28L-78 46M-24 10L-22 43L-37 62M-22 43L-9 66M-18 -19L6 -49L23 -59";
  const terminals = "M59 0L77 -29L73 -47M77 -29L90 -33M59 0L77 28L76 46M77 28L90 35";
  const myelin = repeat(3, (i) =>
    at(3 + 22 * i, 0, shape("M-7 -8Q0 -11 7 -8Q11 0 7 8Q0 11 -7 8Q-11 0 -7 -8Z", mint)),
  );
  return (
    line(dendrites, ink, 5) +
    line(terminals, ink, 5) +
    line("M-10 0H66", ink, 10) +
    line("M-10 0H66", sky, 4) +
    myelin +
    shape(
      "M-47 10Q-25 9 -33 28Q-12 2 -4 1Q-15 -2 -7 -21Q-22 -3 -34 -31Q-26 -7 -53 -13Q-31 1 -47 10Z",
      blue,
    ) +
    disc(-27, 0, 15, sky) +
    disc(-27, 0, 7, blue) +
    disc(-27 + pulse * 88, 0, 8, gold) +
    fade(
      ease(pulse, 0.87, 1),
      disc(74, -47, 6, coral) +
        disc(90, -33, 6, coral) +
        disc(76, 46, 6, coral) +
        disc(90, 35, 6, coral),
    )
  );
}

function cell(t: number) {
  const mitochondrion =
    shape("M-18 2C-21 -11 20 -16 19 0C21 16 -17 14 -18 2Z", coral) +
    line("M-10 1L-6 -4L0 4L7 -3L11 1", ink, 2.5);
  const wave = 6 * Math.sin(t * Math.PI);
  const membrane = "M-59 -54C-23 -87 43 -68 67 -30S71 54 18 69S-83 41 -82 -2Q-82 -35 -59 -54Z";
  return turn(
    -6 + 12 * ease(t),
    shape(membrane, blue) +
      at(0, 0, shape(membrane, sky), 0.9) +
      disc(-19, 2, 29 + wave * 0.3, violet) +
      disc(-25, -4, 12, gold) +
      at(36, 23 - wave, turn(-50 + wave, mitochondrion)) +
      at(-9, -45 + wave * 0.4, turn(5, mitochondrion)) +
      line("M-31 39Q-12 48 8 34M-23 49Q-8 54 3 46M23 -37Q37 -32 36 -17M16 -31Q28 -27 27 -15") +
      disc(-54, -23, 6, white) +
      disc(-7, 12, 5, mint) +
      disc(53, -10, 5, white) +
      line("M-52 -45Q-43 -54 -28 -56", white, 5),
  );
}

export const nature = { sun, cloud, drop, leaf, globe, brain, neuron, cell };
