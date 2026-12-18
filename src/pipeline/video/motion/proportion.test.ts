import { expect, it } from "vitest";
import { percentOf } from "./proportion.ts";
import { renderScene } from "./scene.ts";
import { sceneSchema } from "./scene-schema.ts";

const scene = {
  kind: "proportion",
  title: "Spam detection",
  part: 9,
  total: 18,
  partLabel: "correct",
  totalLabel: "flags",
} as const;
it("shows one mark per case and places the result after the count", () => {
  const start = renderScene(scene, 0, {});
  const end = renderScene(scene, 1, {});
  expect(start).not.toContain("50%");
  expect(end).toContain("= 50%");
  expect(end).toContain("18 flags");
  expect(end.match(/M-15 0L-4 12L17 -13/g)).toHaveLength(9);
  expect(end.match(/r="36.8"/g)).toHaveLength(18);
});
it("distinguishes exact percentages from rounded results for all allowed counts", () => {
  for (let total = 1; total <= 100; total++) {
    for (let part = 0; part <= total; part++) {
      const [sign, n] = percentOf(part, total).split(" ");
      const tenths = Math.round(Number.parseFloat(n ?? "") * 10);
      expect(Math.abs(tenths * total - part * 1000)).toBeLessThanOrEqual(total / 2);
      expect(sign === "=").toBe(tenths * total === part * 1000);
    }
  }
});
it.each([
  [2, 1],
  [-1, 3],
  [1, 101],
  [0, 0],
  [2.2, 5],
])("refuses inconsistent counts %i / %i", (part, total) => {
  expect(sceneSchema.safeParse({ ...scene, part, total }).success).toBe(false);
});
