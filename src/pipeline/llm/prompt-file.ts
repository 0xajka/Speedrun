import { readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { FencedText } from "../prompts/untrusted.ts";

export const promptDirectory =
  join(dirname(fileURLToPath(import.meta.url)), "../../..", "prompts") + sep;

export type MessagePattern = { system: string; inputPattern: string };

const texts = new Map<string, string>();
const compiled = new Map<string, MessagePattern>();

export function readPrompt(file: string): string {
  const key = join(promptDirectory, file);
  if (!key.startsWith(promptDirectory)) throw new Error(`Invalid prompt path: ${file}`);
  const saved = texts.get(key);
  if (typeof saved === "string") return saved;
  const data = readFileSync(key, { encoding: "utf8" });
  const body = data.endsWith("\n") ? data.slice(0, -1) : data;
  texts.set(key, body);
  return body;
}

export function parsePrompt(source: string, name: string): MessagePattern {
  const rows = source.split("\n");
  const cut = rows.findIndex((row) => row.trimEnd() === "---");
  if (cut === -1)
    throw new Error(`${name}: expected a '---' divider between instructions and input`);
  const system = rows.slice(0, cut).join("\n").trimEnd();
  const inputPattern = rows
    .slice(cut + 1)
    .join("\n")
    .trimStart();
  return { system, inputPattern };
}

export function readMessagePattern(file: string): MessagePattern {
  const fromCache = compiled.get(file);
  if (fromCache) return fromCache;
  const parsed = parsePrompt(readPrompt(file), `readMessagePattern: ${file}`);
  compiled.set(file, parsed);
  return parsed;
}

export function substitute(
  source: string,
  fields: Record<string, string>,
  name: string,
  strict: boolean,
) {
  const absent = new Set<string>();
  const remaining = new Set(Object.keys(fields));
  const filled = source.replace(/\[\[([^\]\n]*)\]\]/gu, (slot, key: string) => {
    if (!/^[a-z][a-zA-Z0-9_]*$/u.test(key)) {
      throw new Error(`Invalid binding ${slot} in ${name}.`);
    }
    const value = fields[key];
    if (!Object.hasOwn(fields, key) || typeof value !== "string") {
      if (!strict) throw new Error(`No value supplied for ${slot} in ${name}.`);
      absent.add(key);
      return slot;
    }
    remaining.delete(key);
    return value;
  });
  if (strict && (absent.size || remaining.size)) {
    const list = (keys: Set<string>) => `[${Array.from(keys).join(", ")}]`;
    throw new Error(`bindInputs ${name}: unfilled ${list(absent)}, unused ${list(remaining)}`);
  }
  return filled;
}

export function bindInputs(
  source: string,
  bindings: Record<string, FencedText>,
  label: string,
): FencedText {
  return substitute(source, bindings, label, true) as FencedText;
}
