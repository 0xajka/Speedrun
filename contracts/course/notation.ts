import { languageAliasNames, languageNames } from "@shikijs/langs";
import { z } from "zod";

const NOTATION_FORMATS = ["latex", "code"] as const;

export const language = z
  .string()
  .max(32)
  .trim()
  .toLowerCase()
  .overwrite((name) => (name === "c++" ? "cpp" : name === "c#" ? "csharp" : name))
  .pipe(z.enum([...languageNames, ...languageAliasNames, "plaintext"]))
  .brand<"NotationLanguage">();

export const notationRecord = z.object({
  format: z.enum(NOTATION_FORMATS),
  text: z.string().min(1),
  language: language.optional(),
});

export type NotationRecord = z.infer<typeof notationRecord>;

export type Notation =
  | { readonly format: "latex"; readonly text: string; readonly language: null }
  | {
      readonly format: "code";
      readonly text: string;
      readonly language: z.output<typeof language>;
    };
