import { type FieldReader, fieldReader, readString } from "./json-fields.ts";
import type { ClosingTask } from "./types.ts";

export function readClosing(topic: FieldReader): ClosingTask {
  const path = `${topic.where}.closing`;
  if (!Object.hasOwn(topic.object, "closing")) {
    topic.problems.push(`Missing ${path}. Convert earlier course files before loading them.`);
    return { mode: "bound", scopeLimit: "" };
  }
  const input = fieldReader(topic.object.closing, path, topic.problems);
  const required = (key: string) => {
    const text = readString(input, key);
    if (!text.trim()) topic.problems.push(`${path} requires a nonempty ${key}.`);
    return text;
  };
  const { mode } = input.object;
  switch (mode) {
    case "bound":
      return { mode, scopeLimit: required("scopeLimit") };
    case "misrule":
      return { mode, mistakenBelief: required("mistakenBelief") };
    case "contrast":
      return {
        mode,
        compareWith: required("compareWith"),
        decidingProperty: required("decidingProperty"),
      };
    default:
      topic.problems.push(`Choose contrast, bound or misrule at ${path}.mode.`);
      return { mode: "bound", scopeLimit: "" };
  }
}
