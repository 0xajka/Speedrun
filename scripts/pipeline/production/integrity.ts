import { lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { readJsonFile, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import { mapPool } from "../../../src/pipeline/run/pool.ts";
import { fileDigest } from "../../../src/pipeline/video/motion/render.ts";

const name = "checksums.json";
const inventory = z.object({
  format: z.literal("artifact-sha256-v1"),
  files: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/u)),
});

function artifacts(dir: string, prefix = ""): string[] {
  const names = readdirSync(join(dir, prefix)).sort();
  return names.flatMap((entry) => {
    const path = prefix ? `${prefix}/${entry}` : entry;
    if (path === "run.json" || path === name) return [];
    const file = lstatSync(join(dir, path));
    if (file.isDirectory()) return artifacts(dir, path);
    if (!file.isFile()) throw new Error(`integrity: unexpected file type at ${path}`);
    return [path];
  });
}

async function contents(dir: string) {
  const pairs = await mapPool(
    artifacts(dir),
    4,
    async (file) => [file, await fileDigest(join(dir, file))] as const,
  );
  return { format: "artifact-sha256-v1", files: Object.fromEntries(pairs) };
}

export async function seal(dir: string) {
  const data = await contents(dir);
  writeJsonAtomic(join(dir, name), data);
  return {
    algorithm: "sha256",
    count: Object.keys(data.files).length,
    digest: sha256(JSON.stringify(data)),
  };
}

export async function verify(dir: string, digest: string) {
  const expected = inventory.parse(readJsonFile(join(dir, name)));
  if (sha256(JSON.stringify(expected)) !== digest) throw new Error("integrity: changed checksums");
  const actual = await contents(dir);
  const names = [...new Set([...Object.keys(expected.files), ...Object.keys(actual.files)])];
  const changed = names.filter((k) => actual.files[k] !== expected.files[k]);
  if (changed.length)
    throw new Error(`integrity: changed, missing or extra outputs: ${changed.join(", ")}`);
  return { files: names.length, digest };
}
