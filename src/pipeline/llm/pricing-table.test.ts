import { describe, expect, it } from "vitest";
import { PRICE_MAX_AGE_DAYS, PRICE_TABLE, type PriceRow, staleRows } from "./pricing-table.ts";

const sample: PriceRow = {
  id: "openai/gpt-6.2-astra:inputToken",
  route: "gateway",
  vendor: "openai",
  model: "openai/gpt-6.2-astra",
  unit: "inputToken",
  usdPerUnit: 8 / 1_000_000,
  batchMultiplier: 0.5,
  longPromptAbove: 272_000,
  longPromptMultiplier: 2,
  evidence: "measured",
  sourceUrl: "https://developers.openai.com/api/docs/pricing",
  checkedOn: "2026-12-03",
};

describe("PRICE_TABLE", () => {
  it("routes every row through the gateway except Cartesia, which is direct", () => {
    const offGateway = PRICE_TABLE.filter((row) => row.route !== "gateway");
    expect(offGateway.length).toBeGreaterThan(0);
    for (const row of offGateway) expect(row.vendor, row.id).toBe("cartesia");
    for (const row of PRICE_TABLE.filter((r) => r.vendor === "cartesia")) {
      expect(row.route, row.id).toBe("direct");
    }
  });

  it("prices every vendor pricing names and no Google or DeepSeek model", () => {
    expect(new Set(PRICE_TABLE.map((row) => row.vendor))).toEqual(
      new Set(["anthropic", "openai", "mistral", "exa", "cartesia"]),
    );
    for (const row of PRICE_TABLE) expect(row.model, row.id).not.toMatch(/gemini|google|deepseek/i);
  });

  it("gives every row a unique id, a positive price, a source and an evidence label", () => {
    expect(new Set(PRICE_TABLE.map((row) => row.id)).size).toBe(PRICE_TABLE.length);
    for (const row of PRICE_TABLE) {
      expect(row.usdPerUnit, row.id).toBeGreaterThan(0);
      expect(row.sourceUrl, row.id).toMatch(/^https:\/\//);
      expect(["measured", "inferred", "guess"], row.id).toContain(row.evidence);
    }
  });

  it(`has no row whose checkedOn is over ${PRICE_MAX_AGE_DAYS} days old`, () => {
    expect(staleRows(PRICE_TABLE, new Date()).map((row) => row.id)).toEqual([]);
  });
});

describe("staleRows", () => {
  it("keeps a row checked exactly 45 days ago and flags one checked 46 days ago", () => {
    expect(staleRows([sample], new Date("2027-01-17T00:00:00Z"))).toEqual([]);
    expect(staleRows([sample], new Date("2027-01-18T00:00:00Z"))).toEqual([sample]);
  });

  it("throws on a checkedOn that is not a date", () => {
    expect(() => staleRows([{ ...sample, checkedOn: "soon" }], new Date())).toThrow(/staleRows/);
  });
});
