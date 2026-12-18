import { illustrate } from "./illustration.ts";
import { fitText, writeText } from "./layout.ts";
import {
  at,
  disc,
  ease,
  fade,
  gold,
  ink,
  line,
  paper,
  phase,
  shape,
  turn,
} from "./motion-theme.ts";
import type { Scene } from "./scene-schema.ts";

type Sequence = Extract<Scene, { kind: "cycle" | "flow" }>["steps"];

function direction(path: string, x: number, y: number, dx: number, dy: number, color: string) {
  const head = turn(
    (Math.atan2(dy, dx) * 180) / Math.PI,
    shape("M6 0L-19 -15L-15 0L-19 15Z", color),
  );
  return line(path, color, 6) + at(x, y, head);
}

function connection(beat: number, draw: (fraction: number) => string) {
  const reveal = ease(beat, 0.25, 0.98);
  return fade(0.17, draw(1)) + fade(ease(reveal, 0, 0.12), draw(reveal));
}

function timing(beat: number, index: number, count: number) {
  const shown = index === 0 ? 1 : ease(beat, -0.22, 0.1);
  const focus = index === count - 1 ? shown : shown * (1 - ease(beat, 0.74, 1.12));
  return { shown, focus };
}

export function flow(steps: Sequence, time: number) {
  const n = steps.length;
  const gap = 1200 / n;
  const size = n === 2 ? 301 : n === 3 ? 246 : 184;
  const y = 346;
  return steps
    .map(({ label, icon }, index) => {
      const beat = time * n - index;
      const x = 40 + (index + 0.5) * gap;
      const { shown, focus } = timing(beat, index, n);
      const caption = fitText(label, gap - 40, 133, 41);
      const start = x + size / 2 + 14;
      const span = gap - size - 28;
      const bend = span * 0.19;
      const arrow =
        index === n - 1
          ? ""
          : connection(beat, (t) => {
              const end = start + span * t;
              const lift = y - 4 * bend * t * (1 - t);
              const path = `M${start} ${y}Q${start + (span * t) / 2} ${y - 2 * bend * t} ${end} ${lift}`;
              return direction(path, end, lift, span, 4 * bend * (2 * t - 1), ink);
            });
      return (
        arrow +
        fade(focus, disc(x, y, size * 0.54, "#ffe5a1")) +
        fade(0.22 + 0.78 * shown, illustrate(icon, phase(beat), x, y, size * (0.8 + 0.2 * shown))) +
        fade(shown, writeText(caption, x, y + size / 2 + 37 + caption.height / 2, ink))
      );
    })
    .join("");
}

interface Orbit {
  rx: number;
  ry: number;
  y: number;
  gaps: number[];
}

function arc(orbit: Orbit, angle: number, index: number, beat: number) {
  const { rx, ry, gaps } = orbit;
  const start = angle + (gaps[index] ?? 0);
  const end = angle + (2 * Math.PI) / gaps.length - (gaps.at(-index - 1) ?? 0);
  const from = `M${640 + rx * Math.cos(start)} ${orbit.y + ry * Math.sin(start)}`;
  return connection(beat, (fraction) => {
    const a = start + (end - start) * fraction;
    const x = 640 + rx * Math.cos(a);
    const y = orbit.y + ry * Math.sin(a);
    return direction(
      `${from}A${rx} ${ry} 0 0 1 ${x} ${y}`,
      x,
      y,
      -rx * Math.sin(a),
      ry * Math.cos(a),
      gold,
    );
  });
}

export function cycle(scene: Extract<Scene, { kind: "cycle" }>, time: number) {
  const { steps, title } = scene;
  const n = steps.length;
  const three = n === 3;
  const orbit = three
    ? { rx: 492, ry: 222, y: 334, gaps: [0.25, 0.59, 0.47] }
    : { rx: 455, ry: 198, y: 317, gaps: [0.25, 0.89, 0.25, 0.5] };
  const restart = ease(time * n, n - 0.2, n);
  const loop = steps
    .map(({ label, icon }, index) => {
      const beat = time * n - index;
      const angle = (2 * Math.PI * index) / n - Math.PI / 2;
      const x = 640 + orbit.rx * Math.cos(angle);
      const y = orbit.y + orbit.ry * Math.sin(angle);
      const { shown, focus } = timing(beat, index, n);
      const active = index === 0 ? Math.max(focus, restart) : focus * (1 - restart);
      const caption = fitText(label, 300, 73, 32);
      return (
        arc(orbit, angle, index, beat) +
        fade(active, disc(x, y, 82, gold)) +
        fade(
          0.32 + shown * 0.68,
          disc(x, y, 72, paper) + illustrate(icon, phase(beat), x, y, 132),
        ) +
        fade(shown, writeText(caption, x, y + 91 + caption.height / 2, paper))
      );
    })
    .join("");
  return (
    loop + writeText(fitText(title, 495, three ? 155 : 125, 56), 640, three ? 365 : 356, paper)
  );
}
