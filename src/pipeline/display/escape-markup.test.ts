import { expect, it } from "vitest";
import { escapeMarkup } from "./escape-markup.ts";

it.each([
  ["caption", `&lt;a&gt;'&amp;"`],
  ["html", "&lt;a&gt;'&amp;&quot;"],
  ["xml", "&lt;a&gt;&apos;&amp;&quot;"],
] as const)("escapes reserved characters for %s in one pass", (format, expected) => {
  expect(escapeMarkup(`<a>'&"`, format)).toBe(expected);
  expect(escapeMarkup("é 🚲 &lt;", format)).toBe("é 🚲 &amp;lt;");
});
