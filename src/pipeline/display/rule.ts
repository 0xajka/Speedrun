export class NoSpokenForm extends Error {}

export interface SpeechRule {
  readonly name: string;
  readonly pattern: RegExp;
  speak(match: RegExpExecArray): string;
}

export function rule(
  name: string,
  source: string,
  speak: (match: RegExpExecArray) => string,
  flags = "",
): SpeechRule {
  return { name, pattern: new RegExp(source, `${flags}uy`), speak };
}

export const NUMBER = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)`;
export const DECIMAL = String.raw`(?:${NUMBER}(?:\.\d+)?)`;
