import { resolve } from "node:path";
import { parseArgs } from "node:util";
import type { RunOptions } from "./types.ts";

export const RUN_USAGE = `pnpm run pipeline --course course.json --out out [--only id1,id2] [--concurrency 4] [--live]
  [--force] [--skip-escalated] [--rerun-stale] [--estimate-usd N] [--finals-only]
  [--inject-draft id=file[,id=file]]`;

function positive(
  flag: string,
  raw: string | undefined,
  fallback: number,
  integer: boolean,
): number {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) {
    throw new Error(
      `parseRunArgs rejected --${flag} "${raw}". Enter a positive ${integer ? "integer" : "number"}.`,
    );
  }
  return value;
}

export function splitList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function parseInjectDrafts(raw: string | undefined, cwd: string): Map<string, string> {
  const drafts = new Map<string, string>();
  for (const pair of splitList(raw)) {
    const at = pair.indexOf("=");
    const id = at > 0 ? pair.slice(0, at).trim() : "";
    const file = at > 0 ? pair.slice(at + 1).trim() : "";
    if (!id || !file) {
      throw new Error(`parseRunArgs: --inject-draft expects id=file, got "${pair}"`);
    }
    drafts.set(id, resolve(cwd, file));
  }
  return drafts;
}

export function parseRunArgs(argv: readonly string[], cwd: string): RunOptions {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    allowPositionals: false,
    options: {
      course: { type: "string" },
      out: { type: "string" },
      only: { type: "string" },
      concurrency: { type: "string" },
      live: { type: "boolean" },
      force: { type: "boolean" },
      "skip-escalated": { type: "boolean" },
      "rerun-stale": { type: "boolean" },
      "estimate-usd": { type: "string" },
      "finals-only": { type: "boolean" },
      "inject-draft": { type: "string" },
    },
  });
  return {
    coursePath: resolve(cwd, values.course ?? "course.json"),
    outDir: resolve(cwd, values.out ?? "out"),
    only: splitList(values.only),
    concurrency: positive("concurrency", values.concurrency, 4, true),
    live: values.live ?? false,
    force: values.force ?? false,
    skipEscalated: values["skip-escalated"] ?? false,
    rerunStale: values["rerun-stale"] ?? false,
    estimateUsd:
      values["estimate-usd"] === undefined
        ? null
        : positive("estimate-usd", values["estimate-usd"], 0, false),
    finalsOnly: values["finals-only"] ?? false,
    injectDrafts: parseInjectDrafts(values["inject-draft"], cwd),
  };
}
