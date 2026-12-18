import sharp from "sharp";
import { expect, it } from "vitest";
import { circleLayout } from "./overlap.ts";
import { renderScene } from "./scene.ts";
import { sceneSchema } from "./scene-schema.ts";

const example = {
  kind: "overlap",
  title: "Same hits, two scores",
  left: { label: "Flagged messages", total: 8 },
  right: { label: "Actual spam", total: 12 },
  shared: 6,
  sharedLabel: "correct flags",
} as const;

function integrate({ left, right }: ReturnType<typeof circleLayout>) {
  const low = Math.max(left.x - left.r, right.x - right.r);
  const high = Math.min(left.x + left.r, right.x + right.r);
  if (high <= low) return 0;
  const dx = (high - low) / 4096;
  let area = 0;
  for (let i = 0; i < 4096; i++) {
    const x = low + (i + 0.5) * dx;
    const half = Math.sqrt(
      Math.max(0, Math.min(left.r ** 2 - (x - left.x) ** 2, right.r ** 2 - (x - right.x) ** 2)),
    );
    area += 2 * half * dx;
  }
  return area;
}

it("encodes both counts by area and the shared count by intersection under independent numerical integration", () => {
  let maximumError = 0;
  for (let a = 1; a <= 20; a++) {
    for (let b = 1; b <= 20; b++) {
      for (let n = 0; n <= Math.min(a, b); n++) {
        const layout = circleLayout(a, b, n);
        const areaOfOne = (Math.PI * layout.left.r ** 2) / a;
        const error = Math.abs(integrate(layout) / areaOfOne - n);
        maximumError = Math.max(
          maximumError,
          error,
          Math.abs((Math.PI * layout.right.r ** 2) / areaOfOne - b),
        );
      }
    }
  }
  expect(maximumError).toBeLessThan(0.00005);
});

it.each([
  [1000, 1, 1],
  [999, 1000, 998],
  [1000, 1000, 1],
  [1, 1, 0],
  [500, 1000, 0],
  [700, 700, 700],
])("keeps skewed and degenerate groups on screen for %i, %i and %i", (a, b, n) => {
  const layout = circleLayout(a, b, n);
  expect((integrate(layout) * a) / (Math.PI * layout.left.r ** 2)).toBeCloseTo(n, 2);
  for (const disk of [layout.left, layout.right]) {
    expect(disk.x - disk.r).toBeGreaterThan(74);
    expect(disk.x + disk.r).toBeLessThan(682);
    expect(disk.r).toBeLessThanOrEqual(197.0001);
  }
});

it("derives two fractions from one count in a fixed geometry and reveals them in order", async () => {
  const frames = new Set<string>();
  const ratios = ["6 / 8 = 75%", "6 / 12 = 50%"];
  for (const t of [0, 0.2, 0.4, 0.6, 1]) {
    const svg = renderScene(example, t, {});
    expect(svg).not.toMatch(/NaN|Infinity|<script|href=/iu);
    expect(svg.includes(ratios[0] ?? "")).toBe(t > 0.26);
    expect(svg.includes(ratios[1] ?? "")).toBe(t > 0.58);
    if (t === 1) {
      expect(svg).toContain("6 correct flags");
      expect(svg).toContain('width="315"');
      expect(svg).toContain('width="210"');
    }
    const frame = await sharp(Buffer.from(svg)).resize(320).png().toBuffer();
    frames.add(frame.toString("base64"));
  }
  expect(frames.size).toBe(5);
});
it.each([
  { shared: 9 },
  { shared: -1 },
  { shared: 0.15 },
  { shared: Infinity },
  { left: { label: "Bad", total: 0 } },
  { right: { label: "Flagged messages", total: 7 } },
  { percent: 83 },
])("rejects impossible or supplied results", (change) => {
  expect(sceneSchema.safeParse({ ...example, ...change }).success).toBe(false);
});
