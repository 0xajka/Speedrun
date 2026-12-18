import { fingerprintOf } from "../../../src/pipeline/research/clean.ts";

export function cite(host: string, text: string, origin: "library" | "search") {
  const link = `https://${host}/subject`;
  const prefix = "Use this rule. ";
  const passage = prefix + text;
  return {
    page: { link, title: "Reference", text: passage, publishedAt: null },
    citation: {
      link,
      title: "Reference",
      tier: 2,
      publishedAt: null,
      fetchedAt: null,
      origin,
      passageId: `${link}#0`,
      fingerprint: fingerprintOf(passage),
      quote: text,
      start: prefix.length,
      end: passage.length,
    },
  };
}
