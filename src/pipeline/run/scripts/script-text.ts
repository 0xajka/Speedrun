export function normalizeParagraphs(text: string): string {
  return text
    .trim()
    .split("\n\n")
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
    .join("\n\n");
}
