import { describe, expect, it } from "vitest";
import { EMBEDDING_DIMENSIONS, standInEmbedder } from "./embeddings.ts";

const cosine = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

describe("standInEmbedder", () => {
  it("returns one unit vector of the production dimension per text, the same every time", async () => {
    const [first, second] = await standInEmbedder([
      "Rivers carve valleys.",
      "Rivers carve valleys.",
    ]);
    expect(first).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(EMBEDDING_DIMENSIONS).toBe(1536);
    expect(first).toEqual(second);
    expect(cosine(first ?? [], first ?? [])).toBeCloseTo(1, 10);
  });

  it("places passages that share words nearer than passages that do not", async () => {
    const [query, near, far] = await standInEmbedder([
      "how rivers carve valleys",
      "rivers carve deep valleys over time",
      "the senate votes on a budget",
    ]);
    expect(cosine(query ?? [], near ?? [])).toBeGreaterThan(cosine(query ?? [], far ?? []));
  });

  it("refuses empty text, as the production model does", async () => {
    await expect(standInEmbedder(["  "])).rejects.toThrow(/empty text/);
  });
});

it("distinguishes reversed subjects and objects and returns a unit vector for a math symbol", async () => {
  const [a, b, symbol] = await standInEmbedder(["Ana teaches Sam", "Sam teaches Ana", "∞"]);
  expect(a).not.toEqual(b);
  expect(Math.hypot(...(symbol ?? []))).toBeCloseTo(1);
});
