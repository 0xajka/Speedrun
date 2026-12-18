import { FRAME_HEIGHT, FRAME_WIDTH } from "./frames.ts";
import { fitLine, fitText, writeText } from "./layout.ts";
import { disc, ease, fade, line } from "./motion-theme.ts";
import type { Scene, SceneContext } from "./scene-schema.ts";

type Illustrated = Extract<Scene, { kind: "academic" }>;
type Panel = Illustrated["board"][number];
type Example = NonNullable<Panel["example"]>;

const ink = "#171717";
const blue = "#2E6FB7";
const colors = [blue, "#50782B", ink];
const swapSeconds = 0.68;

function label(text: ReturnType<typeof fitLine>, x: number, y: number, color: string) {
  if (text.size < 28) throw new Error("academic: shorten the label to keep it legible");
  return writeText(text, x, y, color, "middle", "Noto Sans");
}

function image(panel: Panel, source: string, cx: number, cy: number, size: number, width = size) {
  const x = cx - width / 2;
  const y = cy - size / 2;
  const art = `<image preserveAspectRatio="xMidYMid meet" xlink:href="data:image/png;base64,${source}" x="${x}" y="${y}" width="${width}" height="${size}"/>`;
  const { mark } = panel;
  if (!mark) return art;
  const type = fitLine(mark.text, size * 0.29, size * 0.24);
  return art + label(type, x + mark.x * width, y + mark.y * size, blue);
}

function balloon(shape: Example["shape"], cx: number, cy: number) {
  if (shape === "plain") return "";
  const oval = `<ellipse cx="${cx}" cy="${cy}" rx="336" ry="161" fill="white" stroke="${ink}" stroke-width="3.5"/>`;
  if (shape === "speech") {
    return (
      oval +
      `<path d="M${cx - 282} ${cy + 84}q-16 43 -83 69q100 -8 138 -37" fill="white" stroke="${ink}" stroke-width="3.5"/>`
    );
  }
  const dots = disc(cx - 323, cy - 102, 17, "white") + disc(cx - 368, cy - 80, 9, "white");
  return `${oval}<g stroke="${ink}" stroke-width="3">${dots}</g>`;
}

function terms(example: Example, cx: number, cy: number, width: number, seconds: number) {
  const { items, action } = example;
  const size = fitLine(items.join(" "), width, items.length === 1 ? 112 : cy < 550 ? 91 : 70).size;
  const words = items.map((item) => fitLine(item, width, size));
  const gap = size * 0.31;
  const fullWidth = words.reduce((sum, w) => sum + w.width + gap, -gap);
  const swap = action === "swap" ? ease(seconds, 0, swapSeconds) : Number(action === "reverse");
  const arc = Math.sin(swap * Math.PI) * Math.min(cy > 550 ? 48 : 78, size * 0.93);
  let left = cx - fullWidth / 2;
  return words
    .map((text, i) => {
      const position = left + text.width / 2;
      left += text.width + gap;
      const x = position + 2 * (cx - position) * swap;
      const y = cy + (i === 0 ? -arc : arc);
      const color = colors[i] ?? ink;
      const item = label(text, x, y, color);
      if (action === "mask" && i === 0) {
        const t = ease(seconds, 0, 0.44);
        return fade(1 - t, item) + fade(t, label(fitLine("?", width, size), x, y, color));
      }
      if (action === "highlight" && i === words.length - 1) {
        const w = text.width * ease(seconds, 0, 0.32);
        return item + line(`M${x - w / 2} ${y + size * 0.6}h${w}`, color, 5);
      }
      return item;
    })
    .join("");
}

function stacked(panel: Panel, art: string, cx: number, paired: boolean, seconds: number) {
  const { heading, example } = panel;
  const top = heading ? 134 : 24;
  const bottom = example ? 528 : 692;
  const size = Math.min(paired ? 590 : 680, bottom - top);
  return (
    image(panel, art, cx, (top + bottom) / 2, size, paired ? size : size * 1.5) +
    (example ? terms(example, cx, 596, 554, seconds) : "")
  );
}

function illustration(panel: Panel, context: SceneContext, paired: boolean, index: number) {
  const { example, heading } = panel;
  const art = context.artwork?.get(panel.image);
  if (!art || !/^[a-zA-Z0-9+/]+={0,2}$/.test(art))
    throw new Error(`academic: missing or invalid artwork ${panel.image}`);
  const cx = paired ? 320 + 640 * index : 640;
  const seconds = context.seconds ?? 0;
  const title = heading
    ? label(fitText(heading, paired ? 578 : 1190, 112, paired ? 47 : 58), cx, 78, ink)
    : "";
  if (paired || !example) {
    return title + stacked(panel, art, cx, paired, seconds);
  }
  const y = heading ? 365 : 300;
  return (
    title +
    image(panel, art, 276, heading ? 408 : 368, heading ? 551 : 570) +
    balloon(example.shape, 894, y) +
    terms(example, 894, y, example.shape === "plain" ? 625 : 575, seconds)
  );
}

function visiblePanels(scene: Illustrated, time: number, context: SceneContext) {
  const reveal = context.revealAt ?? 0.58;
  return scene.answer && time >= reveal && reveal < 1 ? scene.answer : scene.board;
}

export function academicPainter(artwork: ReadonlyMap<string, string>) {
  let last: Illustrated["board"] | undefined;
  let svg = "";
  return (scene: Scene, time: number, context: SceneContext) => {
    if (scene.kind !== "academic") throw new Error("academic: mixed illustration styles");
    const panels = visiblePanels(scene, time, context);
    const moving =
      (context.seconds ?? 0) < swapSeconds && panels.some((panel) => panel.example?.action);
    if (panels !== last || moving) {
      svg = renderAcademic(scene, time, { ...context, artwork });
      last = moving ? undefined : panels;
    }
    return svg;
  };
}

export function renderAcademic(scene: Illustrated, time: number, context: SceneContext) {
  const panels = visiblePanels(scene, time, context);
  const pair = panels.length === 2;
  const body = panels.map((p, i) => illustration(p, context, pair, i)).join("");
  const divider = pair ? line("M640 52V661", "#A9BBD0", 2) : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${FRAME_WIDTH * 2}" height="${FRAME_HEIGHT * 2}" viewBox="0 0 1280 720" stroke-linejoin="round" stroke-linecap="round"><rect width="1280" height="720" fill="white"/>${body}${divider}</svg>`;
}
