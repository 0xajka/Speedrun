import { isJsonObject, type JsonObject } from "../../framework/json-object.ts";

export { isJsonObject, type JsonObject };

export interface FieldReader {
  problems: string[];
  where: string;
  object: JsonObject;
}

export function fieldReader(value: unknown, where: string, problems: string[]): FieldReader {
  const object = isJsonObject(value) ? value : undefined;
  if (!object) problems.push(`Expected a JSON object at ${where}.`);
  return { where, problems, object: object ?? {} };
}

function reader<T>(label: string, accepts: (input: unknown) => input is T, fallback: () => T) {
  return (source: FieldReader, name: string) => {
    const value = source.object[name];
    if (accepts(value)) return value;
    source.problems.push(`Expected ${label} at ${source.where}.${name}.`);
    return fallback();
  };
}

function optional<T>(read: (source: FieldReader, name: string) => T) {
  return (source: FieldReader, name: string) =>
    source.object[name] === undefined ? undefined : read(source, name);
}

const text = (value: unknown) => typeof value === "string";
export const readString = reader("text", text, () => "");
export const readOptionalString = optional(
  reader<string | undefined>("text", text, () => undefined),
);
export const readNumber = reader(
  "a finite number",
  (value): value is number => Number.isFinite(value),
  () => 0,
);
export const readArray = reader<unknown[]>("a list", Array.isArray, () => []);
export const readStringArray = reader(
  "a list of text entries",
  (value): value is string[] => Array.isArray(value) && value.every(text),
  () => [],
);
export const readOptionalStringArray = optional(readStringArray);

export function readNullableString(source: FieldReader, name: string): string | null {
  const value = source.object[name];
  if (value === null || value === undefined) return null;
  if (text(value)) return value;
  source.problems.push(`Expected text or null at ${source.where}.${name}.`);
  return null;
}
