import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readJsonFile, readJsonIfPresent, writeJsonAtomic } from "./json-file.ts";

describe("writeJsonAtomic", () => {
  it("writes pretty JSON and leaves no temp file", () => {
    const dir = mkdtempSync(join(tmpdir(), "json-file-"));
    const path = join(dir, "nested", "a.json");
    writeJsonAtomic(path, { a: 1 });
    expect(readJsonFile(path)).toEqual({ a: 1 });
    expect(readdirSync(join(dir, "nested"))).toEqual(["a.json"]);
  });
});

describe("readJsonIfPresent", () => {
  it("returns null for a missing or broken file", () => {
    const dir = mkdtempSync(join(tmpdir(), "json-file-"));
    expect(readJsonIfPresent(join(dir, "none.json"))).toBeNull();
    writeFileSync(join(dir, "bad.json"), "{");
    expect(readJsonIfPresent(join(dir, "bad.json"))).toBeNull();
  });

  it("names the file when a required read fails", () => {
    expect(() => readJsonFile("/nonexistent/x.json")).toThrow(/readJsonFile: cannot read/);
  });
});
