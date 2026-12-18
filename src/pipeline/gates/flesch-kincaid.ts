import { countSyllables } from "./syllable.ts";

export function gradeFromRatios(meanLength: number, meanSyllables: number): number {
  const wordContribution = meanSyllables * 11.8;
  const lengthContribution = meanLength * 0.39;
  return lengthContribution + wordContribution - 15.59;
}

export function legacyRound(value: number, digits: number): number {
  if (value === 0) return 0;
  const factor = 10 ** digits;
  const shift = value > 0 ? 0.5 : -0.5;
  return Math.floor(factor * value + shift) / factor;
}

function lexicalText(source: string): string {
  return source.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e\u2000-\u206f\u2e00-\u2e7f]+/gu, "");
}

const wordTotal = (line: string) => lexicalText(line).match(/[^ \r\n]+/g)?.length ?? 0;

export function sentenceCount(input: string): number {
  const chunks = input.split(/ *[!?.][\])"']*[\n |](?=[A-Z])/);
  let accepted = 0;
  for (const chunk of chunks) if (wordTotal(chunk) > 2) accepted++;
  return accepted || 1;
}

export function estimateReadingGrade(input: string): number {
  const speech =
    input
      .replace(/\[[^\]]*\]|[#*_>`]/g, " ")
      .match(/\S+/g)
      ?.join(" ") ?? "";
  const total = wordTotal(speech);
  if (!total) return 0;

  const letters = lexicalText(speech.toLocaleLowerCase("en-US"));
  const length = legacyRound(total / sentenceCount(speech), 1);
  const pronunciation = legacyRound(countSyllables(letters) / total, 1);
  const score = gradeFromRatios(length, pronunciation);
  return Number(legacyRound(score, 1).toFixed(2));
}
