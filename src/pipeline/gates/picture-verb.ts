function vocabulary(groups: string[]): Set<string> {
  return new Set(groups.join(" ").split(" "));
}

const modifiers = vocabulary([
  "a an the another every some any no each one two three such",
  "this these those that what which whose my his her its our their your own",
  "accurate actual best better blurry broad broader big bigger biggest clear clearer",
  "complete detailed different distorted exact fair false final first flat full fuller",
  "general good honest huge inner large larger last little mental moving new next",
  "old overall partial perfect precise pretty real rough same second sharp simple",
  "single small smaller still tiny total true vivid whole wide wider",
]);

const complements = vocabulary(["a an the that this it them your yourself", "what where how why"]);

const nounFollowers = vocabulary([
  "about as at by for from in into of on onto over per than to under via with",
  "that which who whom whose are be been being is was were do does did had has have",
  "can could may might must shall should will would show showed showing shows",
  "alike also and both but here itself nor now or so then there together too yet",
]);

const subjects = vocabulary([
  "i they we you can could may might should will would",
  "just never now to",
]);
const coordination = new Set(["and", "nor", "or"]);

function compound(word: string): boolean {
  return /^(?:(?:book|card|day|element|frame|postcard|window)s?|form|galler(?:ies|y)|perfect|quality)$/.test(
    word,
  );
}

function actsAsVerb(left: string, right: string): boolean {
  const prior = left.match(/\b(\w+)\s$/)?.[1] ?? "";
  const next = right.match(/^\s+(\w+)/)?.[1] ?? "";
  const joined = compound(next);
  if (!joined && (left === "" || /[.?!]["'”’)\]]*\s+$/.test(left))) return true;
  if (
    !joined &&
    (subjects.has(left.match(/\b(\w+)\s+$/)?.[1] ?? "") ||
      /\b(?:do not|don['’]?t|let['’]?s)\s+$/.test(left))
  )
    return true;
  if (modifiers.has(prior) || /^\d+$/.test(prior)) return false;
  if (complements.has(next) && !coordination.has(prior)) return true;
  return !joined && !nounFollowers.has(next) && /^\s+[a-z]/.test(right);
}

export function pictureInstruction(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const { index } of lower.matchAll(/\bpicture\b/g)) {
    const end = index + "picture".length;
    if (actsAsVerb(lower.slice(0, index), lower.slice(end))) return text.slice(index, end);
  }
  return;
}
