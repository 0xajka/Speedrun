import { unicodePattern } from "./unicode-pattern.ts";

const EVIDENCE = unicodePattern(
  /[A-Za-z0-9]|(?![\p{ASCII}\p{Default_Ignorable_Code_Point}\u2800])[\p{L}\p{N}\p{S}]/u,
);
export const hasVisibleEvidence = (value: string) => EVIDENCE.test(value);
