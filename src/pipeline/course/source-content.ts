import {
  lessonPack,
  type PackScope,
  SOURCE_BOOK,
  type SourcePack,
  topicPack,
} from "./source-pack.ts";
import type { Cell, Course } from "./types.ts";

const VERIFIED_HEADING = "Statements available for this decision:";
const EXAMPLES_HEADING =
  "Case roles: demonstrate the anchor. Use boundaries, near misses and excluded cases only for comparison.";
const BOUNDARY_HEADING = "Limits and nonmembers:";
const MISCONCEPTIONS_HEADING = "Mistaken inferences to correct:";

function headerOf(pack: SourcePack): string {
  const subject =
    pack.scope === "concept"
      ? `LESSON ${pack.lessonId}, focus "${pack.conceptTerm ?? ""}"`
      : `LESSON ${pack.lessonId}`;
  return `Evidence for ${subject}:`;
}

function section(heading: string, lines: string[]): string[] {
  return lines.length > 0 ? ["", heading, ...lines] : [];
}

function formatEvidencePacket(pack: SourcePack): string {
  const scopeTag = (scope: PackScope) =>
    pack.scope === "concept" && scope === "lesson" ? " [LESSON-level]" : "";
  return [
    headerOf(pack),
    ...section(
      VERIFIED_HEADING,
      pack.claims.map((claim) => `- ${claim.text}${scopeTag(claim.scope)} [${SOURCE_BOOK}]`),
    ),
    ...section(
      EXAMPLES_HEADING,
      pack.examples.map((example) => `- ${example.entity} (${example.role})`),
    ),
    ...section(
      BOUNDARY_HEADING,
      pack.boundary.map((text) => `- "${text}" (${SOURCE_BOOK})`),
    ),
    ...section(
      MISCONCEPTIONS_HEADING,
      pack.misconceptions.map((text) => `- ${text}`),
    ),
  ].join("\n");
}

function packFor(course: Course, cell: Cell): SourcePack {
  return cell.kind === "lesson" ? lessonPack(course, cell.id) : topicPack(course, cell.id);
}

export function sourceContentFor(course: Course, cell: Cell): string {
  return formatEvidencePacket(packFor(course, cell));
}
