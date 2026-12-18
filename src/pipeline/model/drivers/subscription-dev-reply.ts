import { decodeOr, isJsonObject } from "../../../framework/json-object.ts";
import { isRetryableStatus } from "../../llm/errors.ts";
import type { ModelResponse, ModelUsage } from "../types.ts";
import type { ProcessExit } from "./subscription-dev-process.ts";

export class SubscriptionDevReplyError extends Error {
  readonly retryable: boolean;

  constructor(label: string, problem: string, retryable: boolean) {
    super(`subscription-dev driver: ${label} ${problem}`);
    this.name = "SubscriptionDevReplyError";
    this.retryable = retryable;
  }
}

interface ReplyContext {
  label: string;
  model: string;
  structured: boolean;
  streamed?: boolean;
}

const tail = (text: string): string => text.trim().slice(-300);

function objectOf(value: unknown) {
  return isJsonObject(value) ? value : null;
}

function tokenCount(usage: Record<string, unknown>, field: string, context: ReplyContext): number {
  const value = usage[field];
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new SubscriptionDevReplyError(
      context.label,
      `reply usage.${field} is not a token count`,
      false,
    );
  }
  return value;
}

function usageOf(value: unknown, context: ReplyContext): ModelUsage {
  const usage = objectOf(value);
  if (!usage) throw new SubscriptionDevReplyError(context.label, "reply has no usage", false);
  return {
    inputTokens: tokenCount(usage, "input_tokens", context),
    outputTokens: tokenCount(usage, "output_tokens", context),
    cacheReadTokens: tokenCount(usage, "cache_read_input_tokens", context),
    cacheWriteTokens: tokenCount(usage, "cache_creation_input_tokens", context),
  };
}

function failure(reply: Record<string, unknown>, context: ReplyContext): SubscriptionDevReplyError {
  const status = reply.api_error_status;
  const retryable = typeof status === "number" ? isRetryableStatus(status) : true;
  const said = typeof reply.result === "string" ? reply.result : String(reply.subtype);
  return new SubscriptionDevReplyError(context.label, `failed: ${tail(said)}`, retryable);
}

function textOf(reply: Record<string, unknown>, context: ReplyContext): string {
  if (context.structured) {
    return reply.structured_output === undefined ? "" : JSON.stringify(reply.structured_output);
  }
  if (typeof reply.result !== "string") {
    throw new SubscriptionDevReplyError(context.label, "reply has no result text", true);
  }
  return reply.result;
}

export function parseClaudeReply(exit: ProcessExit, context: ReplyContext): ModelResponse {
  const reply = context.streamed
    ? exit.stdout
        .trimEnd()
        .split("\n")
        .reverse()
        .map((line) => objectOf(decodeOr(line, null)))
        .find((event) => event?.type === "result")
    : objectOf(decodeOr(exit.stdout, null));
  if (reply?.type !== "result") {
    throw new SubscriptionDevReplyError(
      context.label,
      context.streamed
        ? `got no image result (exit ${exit.code})`
        : `got no JSON result (exit ${exit.code}): ${tail(exit.stderr) || tail(exit.stdout)}`,
      true,
    );
  }
  if (reply.is_error !== false || reply.subtype !== "success") throw failure(reply, context);
  return {
    text: textOf(reply, context),
    stopReason: typeof reply.stop_reason === "string" ? reply.stop_reason : "end_turn",
    usage: usageOf(reply.usage, context),
    model: context.model,
  };
}
