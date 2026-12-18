import {
  type FieldReader,
  fieldReader,
  isJsonObject,
  readArray,
  readNullableString,
  readString,
  readStringArray,
} from "./json-fields.ts";
import type { KitBeat, KitExhibit, KitSayAs, TeachingKit } from "./types.ts";

const SAY_FORMS = ["ipa", "soundsLike", "spell", "word"] as const;
const SAY_SOURCES = ["passage", "model", "owner", "report"] as const;
const EXHIBIT_KINDS = ["formula", "worked", "code", "table"] as const;
const IMAGE_KINDS = ["real", "drawn", "generated", "none"] as const;

function pick<T extends string>(
  reader: FieldReader,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const value = reader.object[key];
  const found = allowed.find((option) => option === value);
  if (found !== undefined) return found;
  reader.problems.push(`Choose ${reader.where}.${key} from ${allowed.join(", ")}.`);
  return fallback;
}

function parseBeat(value: unknown, where: string, problems: string[]): KitBeat {
  const reader = fieldReader(value, where, problems);
  return { beat: readString(reader, "beat"), statements: readStringArray(reader, "statements") };
}

function parseSayAs(value: unknown, where: string, problems: string[]): KitSayAs {
  const reader = fieldReader(value, where, problems);
  return {
    text: readString(reader, "text"),
    say: readString(reader, "say"),
    form: pick(reader, "form", SAY_FORMS, "soundsLike"),
    source: pick(reader, "source", SAY_SOURCES, "model"),
    caseSensitive: reader.object.caseSensitive === true,
  };
}

function parseExhibit(value: unknown, where: string, problems: string[]): KitExhibit {
  const reader = fieldReader(value, where, problems);
  return {
    id: readString(reader, "id"),
    kind: pick(reader, "kind", EXHIBIT_KINDS, "formula"),
    notation: readString(reader, "notation"),
    language: readNullableString(reader, "language"),
    steps: readStringArray(reader, "steps"),
    alt: readString(reader, "alt"),
  };
}

export function parseKit(value: unknown, where: string, problems: string[]): TeachingKit | null {
  if (value === undefined || value === null) return null;
  if (!isJsonObject(value)) {
    problems.push(`${where}: kit must be an object`);
    return null;
  }
  const reader = fieldReader(value, `${where}: kit`, problems);
  return {
    beats: readArray(reader, "beats").map((beat, index) =>
      parseBeat(beat, `${reader.where} beat ${index + 1}`, problems),
    ),
    otherNames: readStringArray(reader, "otherNames"),
    sayAs: readArray(reader, "sayAs").map((entry, index) =>
      parseSayAs(entry, `${reader.where} sayAs ${index + 1}`, problems),
    ),
    exhibits: readArray(reader, "exhibits").map((entry, index) =>
      parseExhibit(entry, `${reader.where} exhibit ${index + 1}`, problems),
    ),
    imageKind: pick(reader, "imageKind", IMAGE_KINDS, "none"),
  };
}
