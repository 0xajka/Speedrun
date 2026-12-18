import type { Recording } from "./drivers/recorded.ts";
import type { ModelResponse, ModelUsage } from "./types.ts";

function fail(where: string, problem: string): never {
  throw new Error(`parseRecording: ${where} ${problem}`);
}

function objectAt(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(where, "is not an object");
  }
  return Object.fromEntries(Object.entries(value));
}

function stringAt(record: Record<string, unknown>, field: string, where: string): string {
  const value = record[field];
  if (typeof value !== "string") fail(`${where}.${field}`, "is not a string");
  return value;
}

function usageAt(value: unknown, where: string): ModelUsage {
  const record = objectAt(value, where);
  const count = (field: keyof ModelUsage): number => {
    const tokens = record[field];
    if (typeof tokens !== "number" || !Number.isInteger(tokens) || tokens < 0) {
      fail(`${where}.${field}`, "is not a token count");
    }
    return tokens;
  };
  return {
    inputTokens: count("inputTokens"),
    outputTokens: count("outputTokens"),
    cacheReadTokens: count("cacheReadTokens"),
    cacheWriteTokens: count("cacheWriteTokens"),
  };
}

export function parseModelResponse(value: unknown, where: string): ModelResponse {
  const record = objectAt(value, where);
  return {
    text: stringAt(record, "text", where),
    stopReason: stringAt(record, "stopReason", where),
    model: stringAt(record, "model", where),
    usage: usageAt(record.usage, `${where}.usage`),
  };
}

export function parseRecording(text: string): Recording {
  const answers = objectAt(objectAt(JSON.parse(text), "file").answers, "answers");
  const recording = new Map<string, ModelResponse[]>();
  for (const [key, list] of Object.entries(answers)) {
    if (!/^[0-9a-f]{64}$/.test(key)) fail(`answers key ${key}`, "is not a request hash");
    if (!Array.isArray(list) || list.length === 0) fail(`answers.${key}`, "has no answers");
    recording.set(
      key,
      list.map((answer, index) => parseModelResponse(answer, `answers.${key}[${index}]`)),
    );
  }
  return recording;
}

export function serializeRecording(recording: Recording): string {
  const keys = [...recording.keys()].sort();
  const answers = Object.fromEntries(keys.map((key) => [key, recording.get(key) ?? []]));
  return `${JSON.stringify({ answers }, null, 2)}\n`;
}
