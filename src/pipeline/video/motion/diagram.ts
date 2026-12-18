import { diagramSymbol } from "./diagram-symbols.ts";
import { diagramType } from "./diagram-type.ts";
import { FRAME_HEIGHT, FRAME_WIDTH } from "./frames.ts";
import { fitLine, fitText, writeText } from "./layout.ts";
import { at, ease, fade, line } from "./motion-theme.ts";
import type { Scene, SceneContext } from "./scene-schema.ts";

type Diagram = Extract<Scene, { kind: "diagram" }>;
type Panel = Diagram["board"]["left"];
type Change = Diagram["change"];
const ink = "#191918";
const teal = "#205D61";
const rust = "#C44126";
const yellow = "#F7C933";
const white = "#FFFFFF";

function rect(x: number, y: number, width: number, height: number, fill: string) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`;
}

function tag(text: string, x: number, y: number, accent: string) {
  const fit = fitLine(text.toUpperCase(), 475, 27);
  const width = fit.width + 36;
  return rect(x - width / 2, y - 23, width, 46, accent) + writeText(fit, x, y, white);
}

function termStrip(
  panel: Panel,
  x: number,
  y: number,
  change: Change,
  seconds: number,
  paired: boolean,
) {
  const { words, width, size, gap } = diagramType(panel, paired);
  const focus = change && change.kind !== "showRight" ? change.item - 1 : -1;
  const drop = change?.kind === "remove" ? ease(seconds, 0.39, 0.68) : 0;
  const lost = ((words[focus]?.width ?? 0) + gap) * drop;
  const t = ease(seconds, 0, 0.32);
  let left = x - (width - lost) / 2;
  return words
    .map((w, i) => {
      const center = left + w.width / 2;
      const focused = i === focus;
      left += w.width + gap - (focused ? lost : 0);
      const label = writeText(w, center, y, ink);
      if (!focused || !change || seconds <= 0) return label;
      const start = center - w.width / 2;
      switch (change.kind) {
        case "mask":
          return (
            fade(1 - t, label) + fade(t, writeText(fitLine("?", w.width, size), center, y, rust))
          );
        case "remove":
          return fade(
            1 - ease(seconds, 0.19, 0.39),
            label + line(`M${start} ${y}h${w.width * ease(seconds, 0, 0.19)}`, rust, 7),
          );
        case "highlight":
          return rect(start - 7, y - size * 0.52, (w.width + 14) * t, size * 1.15, yellow) + label;
        case "underline":
          return label + line(`M${start} ${y + size * 0.59}h${w.width * t}`, teal, 6);
        default:
          return label;
      }
    })
    .join("");
}

function drawPanel(
  panel: Panel,
  x: number,
  accent: string,
  other: Panel | undefined,
  change: Change,
  seconds: number,
) {
  const paired = !!other;
  const { symbol, caption } = panel;
  const y = caption || other?.caption ? 348 : 389;
  const heading = tag(panel.label, x, symbol || other?.symbol ? y - 164 : y - 101, accent);
  const art = symbol ? at(x, y + 10, diagramSymbol(symbol, accent, other?.symbol), 1.25) : "";
  const text = termStrip(panel, x, symbol ? y + 176 : y + 25, change, seconds, paired);
  const below = caption
    ? writeText(
        fitText(caption, paired ? 512 : 1088, 96, paired ? 33 : 40, false),
        x,
        symbol ? 632 : 520,
        ink,
      )
    : "";
  return heading + art + text + below;
}

function arrow(t: number) {
  return (
    line(`M578 369h${119 * t}`, ink, 5) +
    fade(ease(t, 0.72, 1), line("M675 348l23 21-23 21", ink, 5))
  );
}

export function renderDiagram(scene: Diagram, time: number, context: SceneContext) {
  const { title, left, right, link } =
    scene.answer && time >= (context.revealAt ?? 0.58) ? scene.answer : scene.board;
  const change = scene.change;
  const seconds = context.changeSeconds ?? 0;
  const heading = writeText(fitLine(title, 1190, 57), 44, 62, ink, "start");
  const selected = change?.kind !== "showRight" ? change : undefined;
  const first = drawPanel(
    left,
    right ? 310 : 640,
    teal,
    right,
    selected?.side === "left" ? selected : undefined,
    seconds,
  );
  const entrance = change?.kind === "showRight" ? ease(seconds, 0, 0.32) : 1;
  const second =
    right && entrance > 0
      ? (link === "flow" ? arrow(entrance) : "") +
        fade(
          entrance,
          drawPanel(
            right,
            970,
            rust,
            left,
            selected?.side === "right" ? selected : undefined,
            seconds,
          ),
        )
      : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME_WIDTH * 2}" height="${FRAME_HEIGHT * 2}" viewBox="0 0 1280 720" stroke-linecap="round" stroke-linejoin="round">${rect(0, 0, 1280, 720, white)}${heading}${first}${second}</svg>`;
}
