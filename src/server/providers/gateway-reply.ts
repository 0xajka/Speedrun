import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { isJsonObject } from "../../framework/json-object.ts";
import { VENDOR_MODEL_IDS } from "../../pipeline/llm/pricing-table.ts";
import { GatewayRefusalError, InvalidModelReply } from "../../pipeline/llm/reply.ts";
import type { ModelResponse, ModelUsage, ToolSchema } from "../../pipeline/model/types.ts";

export { GatewayRefusalError };

export class GatewayInvalidResponseError extends InvalidModelReply {
  readonly retryable = false;

  constructor(detail: string) {
    super(`GatewayInvalidResponseError: ${detail}`);
    this.name = "GatewayInvalidResponseError";
  }
}

function invalid(detail: string): never {
  throw new GatewayInvalidResponseError(detail);
}

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    return invalid("token counts must be non-negative safe integers");
  }
  return value;
}

function cacheCount(detail: unknown, alternate: unknown): number {
  if (detail === undefined) return alternate === undefined ? 0 : count(alternate);
  const tokens = count(detail);
  if (alternate !== undefined && tokens !== count(alternate))
    return invalid("conflicting cache counts");
  return tokens;
}

function parseUsage(raw: unknown): ModelUsage {
  if (!isJsonObject(raw)) return invalid("missing usage");
  const prompt = count(raw.prompt_tokens);
  const outputTokens = count(raw.completion_tokens);
  const total = count(prompt + outputTokens);
  if (raw.total_tokens !== undefined && count(raw.total_tokens) !== total)
    return invalid("inconsistent total tokens");
  const details = raw.prompt_tokens_details;
  if (details !== undefined && details !== null && !isJsonObject(details))
    return invalid("invalid prompt token details");
  const cacheReadTokens = cacheCount(details?.cached_tokens, raw.cache_read_input_tokens);
  const cacheWriteTokens = cacheCount(
    details?.cache_creation_tokens,
    raw.cache_creation_input_tokens,
  );
  const inputTokens = prompt - cacheReadTokens - cacheWriteTokens;
  if (inputTokens < 0) return invalid("cache counts exceed the prompt total");
  return { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens };
}

function readJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return invalid("non-JSON response");
  }
}

interface GatewayTool {
  readonly snapshot: ToolSchema;
  readonly validator: () => z.ZodType;
}

export function gatewayToolChecks() {
  const checks = new WeakMap<ToolSchema, GatewayTool>();
  return (tool: ToolSchema): GatewayTool => {
    const cached = checks.get(tool);
    if (cached && isDeepStrictEqual(cached.snapshot, tool)) return cached;
    const snapshot = structuredClone(tool);
    let compiled: z.ZodType | undefined;
    const validator = () => {
      compiled ??= z.fromJSONSchema(snapshot.input_schema);
      return compiled;
    };
    const check = { snapshot, validator };
    checks.set(tool, check);
    return check;
  };
}

function toolText(message: Record<string, unknown>, tool: GatewayTool): string {
  const calls = message.tool_calls;
  if (!Array.isArray(calls) || calls.length !== 1) return invalid("expected one forced tool call");
  const call: unknown = calls[0];
  if (
    !isJsonObject(call) ||
    call.type !== "function" ||
    !isJsonObject(call.function) ||
    call.function.name !== tool.snapshot.name ||
    typeof call.function.arguments !== "string"
  ) {
    return invalid("forced tool does not match the request");
  }
  const args = readJson(call.function.arguments);
  if (!isJsonObject(args) || !tool.validator().safeParse(args).success) {
    return invalid("tool arguments do not match the requested schema");
  }
  return call.function.arguments;
}

function plainText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content) || !content.length) return invalid("missing text content");
  return content
    .map((part: unknown) => {
      if (!isJsonObject(part) || part.type !== "text" || typeof part.text !== "string")
        return invalid("invalid text content");
      return part.text;
    })
    .join("");
}

function checkCompletion(
  reason: unknown,
  message: Record<string, unknown>,
  tool: GatewayTool | undefined,
): void {
  if (
    reason === "content_filter" ||
    message.refusal != null ||
    (Array.isArray(message.content) &&
      message.content.some((part: unknown) => isJsonObject(part) && part.type === "refusal"))
  ) {
    throw new GatewayRefusalError();
  }
  if (
    message.role !== "assistant" ||
    reason !== (tool ? "tool_calls" : "stop") ||
    (!tool &&
      message.tool_calls != null &&
      !(Array.isArray(message.tool_calls) && !message.tool_calls.length))
  ) {
    invalid("unexpected completion state");
  }
}

export function parseGatewayResponse(
  rawBody: string,
  model: string,
  tool?: GatewayTool,
): ModelResponse {
  const reply = readJson(rawBody);
  if (
    !isJsonObject(reply) ||
    reply.error != null ||
    !Array.isArray(reply.choices) ||
    reply.choices.length !== 1
  )
    return invalid("missing choices or invalid completion envelope");
  if (
    typeof reply.model !== "string" ||
    !(reply.model === model || VENDOR_MODEL_IDS[reply.model] === model)
  ) {
    return invalid("answered model does not match the configured route");
  }
  const choice: unknown = reply.choices[0];
  if (!isJsonObject(choice) || !isJsonObject(choice.message))
    return invalid("missing choice message");
  const message = choice.message;
  checkCompletion(choice.finish_reason, message, tool);
  const text = tool ? toolText(message, tool) : plainText(message.content);
  if (!text.trim()) return invalid("empty completion");
  return {
    text,
    stopReason: tool ? "tool_use" : "end_turn",
    model,
    usage: parseUsage(reply.usage),
  };
}
