import sharp from "sharp";
import { expect, it } from "vitest";
import { fitText, writeText } from "./layout.ts";

it("distinguishes narrow and wide glyphs and keeps short words intact", () => {
  const narrow = fitText("ill ill ill", 230, 140, 45);
  const wide = fitText("WW WW WW", 230, 140, 45);
  expect(narrow.lines).toEqual(["ill ill ill"]);
  expect(wide.lines).toHaveLength(2);
  expect(wide.lines.join(" ")).toBe("WW WW WW");
});

it("keeps a short heading on one line when a small size change is enough", () => {
  const heading = fitText("Binary search", 580, 200, 82);
  expect(heading.lines).toEqual(["Binary search"]);
  expect(heading.size).toBeGreaterThan(67);
});

it.each([
  "W".repeat(36),
  "⟶".repeat(36),
  "Щ".repeat(48),
  "longétiquette".repeat(3),
  "water vapor cools and condenses into droplets",
  "x + y ≤ 3.5 × 10⁴ kg",
  "おおきな川は海へと流れ込む",
  "e\u0301".repeat(48),
])("keeps every grapheme of %s inside its allotted frame region", async (source) => {
  const text = fitText(source, 280, 140, 46);
  expect(text.lines.join("").replaceAll(" ", "")).toBe(source.replaceAll(" ", ""));
  expect(text.lines.some((line) => /^\p{Mark}/u.test(line))).toBe(false);
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400">' +
    writeText(text, 300, 200, "white") +
    "</svg>";
  const { info } = await sharp(Buffer.from(svg)).trim().png().toBuffer({ resolveWithObject: true });
  expect(info.width).toBeGreaterThan(0);
  expect(info.width).toBeLessThanOrEqual(280);
  expect(info.height).toBeLessThanOrEqual(140);
});
