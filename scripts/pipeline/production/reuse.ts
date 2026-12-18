import { readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import { AGENTS, type AgentId } from "../../../src/pipeline/agents.ts";
import { requestKey } from "../../../src/pipeline/model/request-key.ts";
import type { ModelRequest } from "../../../src/pipeline/model/types.ts";
import { readJsonFile } from "../../../src/pipeline/run/json-file.ts";
import { locateProduction } from "./inspect.ts";
import { verify } from "./integrity.ts";

const prior = z.looseObject({
  agent: z.custom<AgentId>((value) => typeof value === "string" && Object.hasOwn(AGENTS, value)),
  model: z.string(),
  system: z.string(),
  user: z.string(),
  label: z.string(),
  maxTokens: z.number(),
  images: z.undefined().optional(),
  requestSha256: z.string().length(64),
});

interface Saved {
  readonly path: string;
  readonly requestSha256: string;
}

function key(request: ModelRequest) {
  return JSON.stringify([
    request.agent,
    request.label,
    request.recordingIndex,
    requestKey(request),
  ]);
}

export async function reusableAnswers(receipt: string) {
  const exchange = dirname(receipt);
  const { dir, state } = locateProduction(dirname(exchange));
  const last = /^(\d+)\.receipt\.json$/u.exec(basename(receipt))?.[1];
  if (!last || exchange !== join(dir, "exchange") || state.mode !== "session" || !state.integrity)
    throw new Error("--reuse-through expects a receipt from a sealed session");
  await verify(dir, state.integrity.digest);
  const names = readdirSync(exchange);
  if (!names.includes(basename(receipt))) throw new Error("--reuse-through: missing receipt");
  const ids = names.flatMap((name) => {
    const id = /^(\d+)\.receipt\.json$/u.exec(name)?.[1];
    return id && Number(id) <= Number(last) ? [id] : [];
  });
  const answers = new Map<string, Saved[]>();
  for (const id of ids.sort((a, b) => Number(a) - Number(b))) {
    const { images: _images, ...request } = prior.parse(
      readJsonFile(join(exchange, `${id}.request.json`)),
    );
    const name = key(request);
    const entries = answers.get(name) ?? [];
    entries.push({
      path: join(exchange, `${id}.response.json`),
      requestSha256: request.requestSha256,
    });
    answers.set(name, entries);
  }
  return (request: ModelRequest) => answers.get(key(request))?.shift();
}

export type Reuse = Awaited<ReturnType<typeof reusableAnswers>>;
