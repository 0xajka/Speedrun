import { lookupForms, norm } from "../course/term-variants.ts";
import type { Need, OrganizeTopic } from "./types.ts";

const NOT_A_TERM = /\b(vs|versus|and|or)\b|[:?]|^(whether|how|why|what|when)\b/i;
const SHORTEST_TERM = 3;

function forms(term: string): string[] {
  const out = [term];
  if (term.endsWith("ies")) out.push(`${term.slice(0, -3)}y`);
  else if (term.endsWith("s")) out.push(term.slice(0, -1));
  else if (term.endsWith("y")) out.push(`${term.slice(0, -1)}ies`, `${term}s`);
  else out.push(`${term}s`, `${term}es`);
  return out;
}

export function termsOf(topic: Pick<OrganizeTopic, "name" | "otherNames">): string[] {
  const names = [topic.name, ...topic.otherNames].filter((name) => !NOT_A_TERM.test(name));
  const terms = names.flatMap(lookupForms).map(norm);
  return [...new Set(terms.flatMap(forms))].filter((term) => term.length >= SHORTEST_TERM);
}

const defines = (topic: OrganizeTopic) => topic.atoms.some((atom) => atom.kind === "definition");

function usedText(topic: OrganizeTopic): string {
  return ` ${norm(topic.atoms.map((atom) => atom.statement).join(" "))} `;
}

export function hardNeeds(topics: readonly OrganizeTopic[]): Need[] {
  const definitions = topics
    .filter(defines)
    .map((topic) => ({ id: topic.id, terms: termsOf(topic) }));
  return topics.flatMap((user) => {
    const text = usedText(user);
    return definitions.flatMap((definer): Need[] => {
      if (definer.id === user.id) return [];
      const terms = definer.terms.filter((term) => text.includes(` ${term} `));
      if (terms.length === 0) return [];
      return [
        {
          topic: user.id,
          needs: definer.id,
          hard: true,
          reason: `uses the term "${terms[0]}"`,
          terms,
        },
      ];
    });
  });
}
