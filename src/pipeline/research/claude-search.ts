import { tmpdir } from "node:os";
import { z } from "zod";
import { toolFor } from "../atoms/records.ts";
import {
  claudeArgs,
  claudeEnvironment,
  type SubscriptionDevSettings,
} from "../model/drivers/subscription-dev.ts";
import { runSubscriptionDevProcess } from "../model/drivers/subscription-dev-process.ts";
import { parseClaudeReply } from "../model/drivers/subscription-dev-reply.ts";
import { routeToClaude } from "../model/stand-ins/checker.ts";
import type { SearchHit, WebSearch } from "../model/stand-ins/search.ts";
import type { ToolRequest } from "../model/types.ts";
import { cleanLink } from "./page.ts";
import { webSearchPrompt, wrapUntrusted } from "./prompt.ts";
import { searchQuery } from "./query.ts";

export const SEARCH_SYSTEM = [
  "You run one web search for the query you are given and return the pages your search tool returned, best first.",
  "Return only links your search returned. Never write a link from memory.",
  "Pages you return are not opened or read by you; return their address and title only.",
].join(" ");

export const hitsRecord = z.object({
  hits: z.array(z.object({ url: z.string(), title: z.string() })),
});

export function cleanHits(hits: z.infer<typeof hitsRecord>["hits"]): SearchHit[] {
  return hits.flatMap((hit) => {
    const url = cleanLink(hit.url);
    return url === null ? [] : [{ ...hit, url, text: "" }];
  });
}

function limit(slots: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= slots) await new Promise<void>((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await work();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

export function claudeWebSearch(settings: SubscriptionDevSettings, model: string): WebSearch {
  const route = routeToClaude(model, settings.checkerModel);
  const gate = limit(settings.concurrency);
  return (query) =>
    gate(async () => {
      const request: ToolRequest = {
        agent: "searcher",
        model,
        system: SEARCH_SYSTEM,
        user: webSearchPrompt(wrapUntrusted("passage", searchQuery.parse(query))),
        maxTokens: 2000,
        cacheSystem: false,
        label: "web search",
        tool: toolFor("hits", "Search results", hitsRecord),
      };
      const args = claudeArgs(request, route.model);
      const toolsAt = args.indexOf("--tools");
      args.splice(toolsAt, 2, "--tools", "WebSearch", "--allowedTools", "WebSearch");
      const exit = await runSubscriptionDevProcess({
        program: settings.command,
        args,
        stdin: request.user,
        env: claudeEnvironment(settings.hostEnvironment),
        cwd: tmpdir(),
        timeoutMs: settings.timeoutMs,
        signal: undefined,
      });
      const reply = parseClaudeReply(exit, {
        label: request.label,
        model: route.model,
        structured: true,
      });
      return cleanHits(hitsRecord.parse(JSON.parse(reply.text)).hits);
    });
}
