import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, watch } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import {
  isToolRequest,
  type ModelRequest,
  type ModelRunner,
} from "../../../src/pipeline/model/types.ts";
import type { ModelFor } from "../../../src/pipeline/models.ts";
import { sha256 } from "../../../src/pipeline/run/inputs-hash.ts";
import { readJsonFile, writeJsonAtomic } from "../../../src/pipeline/run/json-file.ts";
import type { Reuse } from "./reuse.ts";
import type { Attempt } from "./workspace.ts";

const response = z.strictObject({
  requestSha256: z.string().length(64),
  author: z.string().trim().min(1).max(160),
  result: z.union([z.string().trim().min(1), z.record(z.string(), z.unknown())]),
});
const waitLimitMs = 30 * 60 * 1000;
const maxBytes = 1024 * 1024;

class SessionFailure extends Error {
  readonly retryable = false;
}

function readResponse(path: string, hash: string) {
  const info = lstatSync(path);
  if (!info.isFile() || info.size > maxBytes)
    throw new Error("Expected a local response under 1 MiB");
  const data = response.parse(readJsonFile(path));
  if (hash !== data.requestSha256) throw new Error("Response does not match this request");
  return data;
}

function waitForFile(dir: string, name: string, signal: AbortSignal) {
  signal.throwIfAborted();
  const path = join(dir, name);
  return new Promise<string>((resolve, reject) => {
    const watcher = watch(dir, (_event, changed) => {
      if ((!changed || changed === name) && existsSync(path)) finish();
    });
    const cancel = () => finish(signal.reason);
    function finish(error?: unknown) {
      watcher.close();
      signal.removeEventListener("abort", cancel);
      if (error) reject(error);
      else resolve(path);
    }
    watcher.once("error", finish);
    signal.addEventListener("abort", cancel, { once: true });
    if (existsSync(path)) finish();
  });
}

function envelope(id: string, request: ModelRequest, requestId: string) {
  const { signal: _signal, ...body } = request;
  const payload = { id, requestId, ...body };
  return {
    ...payload,
    requestSha256: sha256(JSON.stringify(payload)),
    responseFile: `${id}.response.json`,
    responseFields: ["requestSha256", "author", "result"],
  };
}

function exchange(
  run: Attempt,
  dir: string,
  stop: AbortController,
  newRequestId: () => string,
  reuse?: Reuse,
): ModelRunner {
  let sequence = 0;
  return async (request) => {
    const id = String(++sequence).padStart(3, "0");
    const file = join(dir, `${id}.request.json`);
    const req = envelope(id, request, newRequestId());
    const start = new Date();
    try {
      const signals = [stop.signal, AbortSignal.timeout(waitLimitMs)];
      if (request.signal) signals.push(request.signal);
      const signal = AbortSignal.any(signals);
      signal.throwIfAborted();
      if (existsSync(join(dir, req.responseFile)))
        throw new Error("Unexpected pre-existing response");
      writeJsonAtomic(file, req);
      const saved = reuse?.(request);
      if (saved) {
        const previous = readResponse(saved.path, saved.requestSha256);
        writeJsonAtomic(join(dir, req.responseFile), {
          ...previous,
          requestSha256: req.requestSha256,
        });
        run.output.log(`reused: ${file}`);
      } else run.output.log(`session: ${file}`);
      const path = await waitForFile(dir, req.responseFile, signal);
      const { author, result } = readResponse(path, req.requestSha256);
      const text = typeof result === "string" ? result : JSON.stringify(result);
      const receipt = {
        id,
        author,
        requestId: req.requestId,
        requestSha256: req.requestSha256,
        textSha256: sha256(text),
        ...(saved && { reusedRequestSha256: saved.requestSha256 }),
        requestedAt: start,
        receivedAt: new Date(),
        usage: null,
      };
      writeJsonAtomic(join(dir, `${id}.receipt.json`), receipt);
      run.record({ ...receipt, driver: "session", agent: request.agent, priced: false, usd: null });
      return {
        text,
        model: req.model,
        stopReason: isToolRequest(request) ? "tool_use" : "end_turn",
        usage: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const failure = new SessionFailure(`Session ${id} (${request.label}): ${reason}`, {
        cause: error,
      });
      stop.abort(failure);
      throw failure;
    }
  };
}

export const sessionModel: ModelFor = (agent) => `session/${agent}`;

export function agentSession(run: Attempt, reuse?: Reuse, newRequestId: () => string = randomUUID) {
  const dir = join(run.dir, "exchange");
  mkdirSync(dir);
  run.include("exchange");
  run.output.write("provider.json", {
    driver: "session",
    mode: "session",
    usage: null,
    standIn: true,
  });
  const stop = new AbortController();
  return {
    driver: "session" as const,
    model: sessionModel,
    call: exchange(run, dir, stop, newRequestId, reuse),
    save: () => stop.abort(),
  };
}
