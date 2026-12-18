export interface SpokenName {
  primary: string;
  others: string[];
}

const annotation = /\s*\(([^)]*)\)/g;

function parseLabel(label: string) {
  const aliases: string[] = [];
  const surface = label.replace(annotation, (_, content: string) => {
    if (content.length) aliases.push(content.trim());
    return "";
  });
  return { aliases, surface: surface.trim() };
}

export function lookupForms(label: string): string[] {
  const { aliases, surface } = parseLabel(label);
  const entries = label === surface ? [label] : [label, surface];
  return entries.concat(aliases).filter((name) => name.length > 2);
}

export function norm(label: string): string {
  const words = label
    .toLowerCase()
    .replace(/[-–—]/g, " ")
    .replace(/[^0-9a-z\s]+/g, "");
  return words.match(/\S+/g)?.join(" ") ?? "";
}

function choices(value: string) {
  if (value.includes(" / ")) return value.split("/").map((option) => option.trim());
  const field = value.match(/\S*\/\S*/);
  if (!field) return [value];
  return field[0]
    .split("/")
    .flatMap((choice) => (choice ? [value.replace(field[0], () => choice)] : []));
}

export function labelAlternatives(label: string): string[] {
  const prose = label.replace(annotation, " ").match(/\S+/g)?.join(" ") ?? "";
  return Array.from(new Set(choices(prose))).filter((part) => part.length >= 2);
}

export function spokenName(label: string): SpokenName {
  const { aliases, surface } = parseLabel(label);
  if (surface.includes("/")) {
    const [start = "", alternate = ""] = surface.split("/");
    const ending = alternate.match(/ .*/)?.[0] ?? "";
    const finish = (word: string) => (word.trim() + ending).trim();
    return { primary: finish(start), others: [alternate.trim(), ...aliases.map(finish)] };
  }
  if (!aliases.length) return { primary: surface, others: [] };
  const suffix = label.substring(label.lastIndexOf(")") + 1).trim();
  const extend = (word: string) => `${word.trim()} ${suffix}`.trim();
  return { primary: extend(label.substring(0, label.indexOf("("))), others: aliases.map(extend) };
}

export function writtenHeadName(label: string): string {
  const { surface } = parseLabel(label);
  return surface.replace(/\/[\s\S]*$/, "").trim();
}

export function scanVariants(label: string): string[] {
  const { aliases, surface } = parseLabel(label);
  const concise = aliases.filter((value) => value.split(/\s+/).length < 5);
  return surface ? [surface, ...concise] : concise;
}

export function compactLabel(label: string): string | null {
  const { surface } = parseLabel(label);
  return /^rate of (\s*\S+\s+\S+.*)$/i.exec(surface)?.[1]?.trim() ?? null;
}
