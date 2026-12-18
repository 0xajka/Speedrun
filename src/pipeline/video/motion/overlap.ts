import { fitLine, fitText, writeText } from "./layout.ts";
import { disc, ease, fade, gold, ink, sky, white } from "./motion-theme.ts";
import { percentOf } from "./proportion.ts";
import type { Scene } from "./scene-schema.ts";

type Groups = Extract<Scene, { kind: "overlap" }>;

function segment(r: number, x: number) {
  const angle = Math.acos(Math.max(-1, Math.min(1, x / r)));
  return r * r * (angle - Math.sin(2 * angle) / 2);
}

function distance(a: number, b: number, both: number) {
  let low = Math.abs(a - b);
  let high = a + b;
  if (!both) return high + Math.max(a, b) * 0.1;
  if (both >= Math.round(Math.min(a, b) ** 2)) return low * 0.62;
  for (let i = 0; i < 44; i++) {
    const d = (low + high) / 2;
    const x = (d * d + a * a - b * b) / (2 * d);
    const area = segment(a, x) + segment(b, d - x);
    if (area > both * Math.PI) low = d;
    else high = d;
  }
  return (low + high) / 2;
}

export function circleLayout(a: number, b: number, both: number) {
  const r = Math.sqrt(a),
    s = Math.sqrt(b);
  const d = distance(r, s, both);
  const start = Math.min(-r, d - s);
  const end = Math.max(r, d + s);
  const scale = Math.min(606 / (end - start), 197 / Math.max(r, s));
  const center = 378 - ((start + end) * scale) / 2;
  const left = { x: center, r: r * scale };
  const right = { x: center + d * scale, r: s * scale };
  const x0 = Math.max(left.x - left.r, right.x - right.r);
  const x1 = Math.min(left.x + left.r, right.x + right.r);
  return { left, right, x: (x0 + x1) / 2, lens: Math.max(0, x1 - x0) };
}

const y = 401;
function ring(x: number, r: number, progress: number) {
  const length = 2 * Math.PI * r;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${ink}" stroke-width="5" stroke-dasharray="${progress * length} ${length + 1}" transform="rotate(-90 ${x} ${y})"/>`;
}

function diagram(scene: Groups, time: number) {
  const {
    left: a,
    right: b,
    lens,
    x,
  } = circleLayout(scene.left.total, scene.right.total, scene.shared);
  const enter = ease(time, 0.01, 0.19);
  const show = ease(time, 0.16, 0.32);
  const diameter = Math.min(lens * 0.75, 100);
  return (
    `<defs><clipPath id="common"><circle cx="${a.x}" cy="${y}" r="${a.r}"/></clipPath></defs>` +
    disc(a.x, y, a.r, gold) +
    fade(0.18 + 0.82 * enter, disc(b.x, y, b.r, sky)) +
    fade(show, `<g clip-path="url(#common)">${disc(b.x, y, b.r, ink)}</g>`) +
    ring(a.x, a.r, ease(time, 0.09, 0.45)) +
    ring(b.x, b.r, ease(time, 0.46, 0.82)) +
    (diameter > 42
      ? fade(show, writeText(fitLine(String(scene.shared), diameter, diameter * 0.64), x, y, white))
      : "") +
    fade(
      show,
      writeText(fitText(`${scene.shared} ${scene.sharedLabel}`, 615, 75, 37), 378, 653, ink),
    )
  );
}

function fraction(group: Groups["left"], shared: number, top: number, color: string, t: number) {
  const label = fitText(group.label, 387, 76, 36);
  const ratio = fitLine(`${shared} / ${group.total} ${percentOf(shared, group.total)}`, 460, 53);
  const track = 420;
  return (
    disc(763, top, 21, ink) +
    disc(763, top, 17, color) +
    writeText(label, 800, top, ink, "start") +
    `<rect x="740" y="${top + 116}" width="${track}" height="17" fill="#ddd9cf"/>` +
    fade(t, writeText(ratio, 740, top + 75 + 6 * (1 - t), ink, "start")) +
    (shared > 0 && t > 0
      ? `<rect x="740" y="${top + 116}" width="${((track * shared) / group.total) * t}" height="17" fill="${color}"/>`
      : "")
  );
}

export function overlap(scene: Groups, time: number) {
  return (
    diagram(scene, time) +
    fraction(scene.left, scene.shared, 239, gold, ease(time, 0.26, 0.51)) +
    fraction(scene.right, scene.shared, 477, sky, ease(time, 0.58, 0.85))
  );
}
