import { randomUUID } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  linkSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { readJsonFile, writeJsonAtomic } from "../run/json-file.ts";
import type { CostEvent } from "./cost-event.ts";

const entry = z.looseObject({
  usd: z.number().nonnegative().nullable(),
  priced: z.boolean().optional(),
});

function initialize(journal: string, snapshot: string): void {
  if (existsSync(journal)) return;
  const previous = existsSync(snapshot) ? entry.array().parse(readJsonFile(snapshot)) : [];
  const temporary = `${journal}.${randomUUID()}.tmp`;
  writeFileSync(temporary, previous.map((event) => `${JSON.stringify(event)}\n`).join(""), {
    flush: true,
  });
  try {
    linkSync(temporary, journal);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
  } finally {
    unlinkSync(temporary);
  }
}

export function openCostJournal(outDir: string) {
  const journal = join(outDir, "cost-events.jsonl");
  const snapshot = join(outDir, "cost-events.json");
  initialize(journal, snapshot);
  const read = () =>
    readFileSync(journal, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => entry.parse(JSON.parse(line)));
  const totals = (events: ReturnType<typeof read>) => ({
    spendUsd: events.reduce((sum, event) => sum + (event.usd ?? 0), 0),
    unpricedCalls: events.filter((event) => !(event.priced ?? event.usd !== null)).length,
  });
  return {
    previousUsd: totals(read()).spendUsd,
    append(event: CostEvent) {
      appendFileSync(journal, `${JSON.stringify(event)}\n`, { flush: true });
    },
    finish() {
      const events = read();
      writeJsonAtomic(snapshot, events);
      return totals(events);
    },
  };
}
