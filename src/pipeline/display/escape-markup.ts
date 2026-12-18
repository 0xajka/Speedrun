const encoded: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&apos;",
};

const delimiters = {
  caption: /[&<>]/gu,
  html: /[&<>"]/gu,
  xml: /[&<>"']/gu,
};

export function escapeMarkup(text: string, format: keyof typeof delimiters): string {
  return text.replace(delimiters[format], (symbol) => encoded[symbol] ?? symbol);
}
