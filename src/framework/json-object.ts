export type JsonObject = Record<string, unknown>;

export function isJsonObject(candidate: unknown): candidate is JsonObject {
  if (candidate === null || Array.isArray(candidate)) return false;
  return typeof candidate === "object";
}

export function decodeOr(source: string, fallback: string | null): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return fallback;
  }
}
