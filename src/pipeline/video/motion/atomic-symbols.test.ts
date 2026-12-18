import { describe, expect, it } from "vitest";
import { atomicSymbols, particleRows, placeParticle } from "./atomic-symbols.ts";
import { renderDiagram } from "./diagram.ts";
import { rasterize } from "./frames.ts";
import { diagramScene } from "./scene-schema.ts";

function compare(left: unknown, right: unknown) {
  return diagramScene.parse({
    kind: "diagram",
    board: {
      title: "Atoms",
      left: { label: "First", symbol: left, terms: ["A"] },
      right: { label: "Second", symbol: right, terms: ["B"] },
      link: "contrast",
    },
    change: { kind: "showRight", word: 4 },
  });
}

describe("atomic diagrams", () => {
  it("fades cloud particles toward the edge without compositing a layer per particle", () => {
    const atom = atomicSymbols.atom();
    const alphas = Array.from(atom.matchAll(/fill-opacity="([\d.]+)"/g), (m) => Number(m[1]));
    expect(alphas.length).toBeGreaterThan(0);
    expect(alphas[0]).toBeGreaterThan(alphas.at(-1) ?? 1);
    expect(alphas.every((a, i) => a > 0 && a <= (alphas[i - 1] ?? 1))).toBe(true);
    expect(atom).not.toContain("<g opacity=");
  });
  it("marks a misplaced particle and locates it correctly on the next diagram", () => {
    for (const particle of ["electron", "neutron", "proton"] as const) {
      const outside = "translate(51 -24)";
      const wrong = placeParticle({ particle, misplaced: true });
      const corrected = placeParticle({ particle, misplaced: false });
      expect(wrong.includes(outside)).toBe(particle !== "electron");
      expect(corrected.includes(outside)).toBe(particle === "electron");
      expect(wrong).toContain("M-9-9L9 9");
      expect(corrected).not.toContain("M-9-9L9 9");
    }
    expect(() => compare("atom", { particle: "neutron" })).toThrow();
  });
  it("distinguishes the center from the surrounding cloud on the same atom", async () => {
    const scene = compare("nucleus", "electronCloud");
    const before = renderDiagram(scene, 0, { changeSeconds: -0.1 });
    const after = renderDiagram(scene, 0.8, { changeSeconds: 1 });
    expect(before).not.toContain("SECOND");
    expect(after).toContain("SECOND");
    const image = await rasterize(after, 2);
    const sample = (x: number, y: number) => {
      const i = (y * 2560 + x) * 3;
      return image.subarray(i, i + 3);
    };
    expect(sample(620, 798)).toEqual(sample(1940, 798));
    expect(sample(620 + 18, 798)).not.toEqual(sample(1940 + 18, 798));
    expect(sample(620 + 110, 746)).not.toEqual(sample(1940 + 110, 746));
  });
  it("keeps the proton row still when the other count changes", () => {
    const neutral = { protons: 2, electrons: 2 };
    const negative = { protons: 2, electrons: 3 };
    const isotope = { protons: 2, neutrons: 3 };
    const protonRow = particleRows({ protons: 2, electrons: 0 }, negative);
    const a = particleRows(neutral, negative);
    const b = particleRows(negative, neutral);
    const c = particleRows(isotope, neutral);
    for (const drawing of [a, b, c]) expect(drawing.startsWith(protonRow)).toBe(true);
    expect(b.startsWith(a)).toBe(true);
    expect(a.match(/<path /g)).toHaveLength(4);
    expect(b.match(/<path /g)).toHaveLength(5);
    expect(c.match(/<path /g)).toHaveLength(2);
    expect(c.match(/translate/g)).toHaveLength(5);
  });
  it("accepts a missing lower row but rejects impossible counts and ambiguous comparisons", () => {
    expect(() =>
      compare({ protons: 1, neutrons: 0 }, { protons: 12, electrons: 12 }),
    ).not.toThrow();
    for (const malformed of [
      { protons: 0, neutrons: 1 },
      { protons: 2.5, neutrons: 1 },
      { protons: 1, electrons: -1 },
      { protons: 1, neutrons: 13 },
      { protons: 1, electrons: 1, neutrons: 1 },
      { protons: 2 },
    ])
      expect(() => compare("atom", malformed)).toThrow();
  });
});
