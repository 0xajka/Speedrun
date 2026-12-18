import sharp from "sharp";
import { expect, it } from "vitest";
import { renderScene } from "./scene.ts";
import { type SceneIcon, sceneSchema } from "./scene-schema.ts";

const examples: Record<SceneIcon, string> = {
  brain: "Memory",
  neuron: "Axon",
  signal: "Radio",
  network: "Connections",
  book: "Pages",
  clock: "Time",
  lens: "Focus",
  stack: "Layers",
  cube: "Faces",
  sun: "Light",
  cloud: "Vapor",
  drop: "Water",
  leaf: "Veins",
  cell: "Membrane",
  globe: "Longitude",
  scale: "Balance",
  bars: "Comparison",
  code: "Markup",
  array: "Index",
  path: "Route",
  arrow: "Direction",
  target: "Selection",
  mail: "Open a message",
  filter: "Separate by shape",
  error: "Wrong flag",
  inbox: "Delivered",
  train: "Tram",
  routes: "Alternate ways",
};

it.each(Object.entries(examples))(
  "animates the %s drawing after the text has settled",
  async (icon, label) => {
    const scene = sceneSchema.parse({ kind: "concept", subject: { icon, label }, detail: label });
    const crop = (time: number) =>
      sharp(Buffer.from(renderScene(scene, time, {})))
        .extract({ left: 702, top: 108, width: 504, height: 504 })
        .resize(126, 126)
        .raw()
        .toBuffer();
    const before = await crop(0.4);
    const after = await crop(0.9);
    let changed = 0;
    for (const [i, channel] of before.entries()) {
      if (Math.abs(channel - (after[i] ?? channel)) > 12) changed++;
    }
    expect(changed).toBeGreaterThan(100);
  },
);
