import type { SourcePack } from "./source-pack.ts";

const LOAD_BEARING_HEADING = "**Supported statements:**";
const EXAMPLES_HEADING = "**Assigned cases and their roles:**";
const BOUNDARY_HEADING = "**Conditions and distinctions:**";

function section(heading: string, lines: string[]): string[] {
  return lines.length > 0 ? [`${heading}\n${lines.join("\n")}`] : [];
}

export function formatExcerpts(pack: SourcePack): string | null {
  const claims = pack.claims.map(
    (claim) => `- ${claim.text}${claim.scope === "concept" ? "" : ` _(scope: ${claim.scope})_`}`,
  );
  const examples = pack.examples.map((example) => `- ${example.entity} [${example.role}]`);
  const boundary = pack.boundary.map((text) => `- ${text}`);
  const extract = [
    ...section(LOAD_BEARING_HEADING, claims),
    ...section(EXAMPLES_HEADING, examples),
    ...section(BOUNDARY_HEADING, boundary),
  ].join("\n\n");
  return extract || null;
}
