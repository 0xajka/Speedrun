import { type FencedText, wrapUntrusted } from "../prompts/untrusted.ts";

export class PromptBlock {
  readonly #text: string;

  get text(): FencedText {
    return this.#text as FencedText;
  }

  private constructor(text: string) {
    this.#text = text;
  }

  static source(value: string) {
    return new PromptBlock(wrapUntrusted("passage", value));
  }

  static learnerAnswer(value: string) {
    return new PromptBlock(wrapUntrusted("learner-answer", value));
  }

  static fenced(kind: "atoms" | "course", value: string) {
    return new PromptBlock(wrapUntrusted(kind, value));
  }

  static render(parts: TemplateStringsArray, ...fields: (PromptBlock | string | number)[]) {
    let text = parts[0] ?? "";
    for (const [index, field] of fields.entries()) {
      const next = parts[index + 1] ?? "";
      if (typeof field === "string") {
        text += fencedField(text, field, next);
      } else {
        text += typeof field === "number" ? String(field) : field.text;
      }
      text += next;
    }
    return new PromptBlock(text);
  }

  static reference(value: string) {
    if (!/^[aopqrt][1-9]\d*$/u.test(value)) throw new Error("Invalid atom prompt reference");
    return new PromptBlock(value);
  }

  static date(value: string | null) {
    return value !== null && /^\d{4}-\d{2}-\d{2}$/u.test(value)
      ? new PromptBlock(value)
      : PromptBlock.render`unknown`;
  }

  static word(value: string) {
    if (!/^[a-z_]{1,24}$/u.test(value)) throw new Error("Invalid prompt word");
    return new PromptBlock(value);
  }

  static join(blocks: readonly PromptBlock[], separator: "\n" | "\n\n" | ", ") {
    return new PromptBlock(blocks.map((block) => block.text).join(separator));
  }
}

function fencedField(before: string, field: string, after: string) {
  const prefix = before && !before.endsWith("\n") ? "\n" : "";
  const suffix = after && !after.startsWith("\n") ? "\n" : "";
  return prefix + PromptBlock.source(field).text + suffix;
}

export const prompt = PromptBlock.render;
