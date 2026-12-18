import type { Metered } from "../../atoms/deps.ts";
import type { AtomBrief, Library } from "../../atoms/library.ts";
import { EXAM_BATCH_SIZE } from "../../atoms/mapping/exam.ts";
import { cleanPageText } from "../../research/clean.ts";
import type { PageReader } from "../../research/page.ts";
import type { ResearchRun } from "../../research/session.ts";
import { sha256 } from "../../run/inputs-hash.ts";
import { mapPool } from "../../run/pool.ts";
import { type BuiltSealedItem, buildSealedSet, sealedLine } from "../../sealed/build.ts";

export const questionKey = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\p{P}\s]+/gu, " ")
    .trim();

export function hiddenQuestions(items: readonly { readonly text: string }[]) {
  const hidden = [...new Set(items.map((item) => questionKey(item.text)).filter(Boolean))];
  return (text: string) => {
    const body = ` ${questionKey(text)} `;
    return hidden.some((q) => body.includes(` ${q} `));
  };
}

export function openPages(
  read: PageReader,
  items: readonly { readonly text: string }[],
): PageReader {
  const hidden = hiddenQuestions(items);
  return async (link) => {
    const result = await read(link);
    if (
      result.kind !== "unreadable" &&
      (hidden(result.page.text) || hidden(result.page.title ?? ""))
    ) {
      return { kind: "unreadable", link, reason: "Page reproduces a hidden assessment question." };
    }
    return result;
  };
}

function safeSources(research: ResearchRun, labels: Set<string>) {
  const sources = research.sources.flatMap((s) => {
    if (cleanPageText(s.title ?? "").suspect) return [];
    const passages = s.passages
      .filter((p) => !p.suspect && !cleanPageText(p.text).suspect)
      .map((p) => p.text);
    return passages.length
      ? [
          {
            id: s.link,
            title: s.title ?? "",
            tier: s.tier,
            passages,
            evidenceKinds: s.evidenceKinds,
            related: s.objectives.some((o) => labels.has(o)),
          },
        ]
      : [];
  });
  return sources.sort((a, b) => Number(b.related) - Number(a.related));
}

function distinctItems(raw: readonly BuiltSealedItem[]) {
  const seen = new Set<string>();
  return raw.flatMap((item) => {
    const name = questionKey(item.text);
    if (
      !name ||
      !item.answer.trim() ||
      seen.has(name) ||
      cleanPageText(item.text).suspect ||
      cleanPageText(item.answer).suspect
    )
      return [];
    seen.add(name);
    return [
      {
        ...item,
        id: `q-${sha256(JSON.stringify([item.objective, name])).slice(0, 24)}`,
        label: `q${seen.size}`,
      },
    ];
  });
}

export async function holdout(brief: AtomBrief, research: ResearchRun, meter: Metered) {
  const { objectives } = brief;
  const chunks = Array.from({ length: Math.ceil(objectives.length / EXAM_BATCH_SIZE) }, (_, i) =>
    objectives.slice(i * EXAM_BATCH_SIZE, (i + 1) * EXAM_BATCH_SIZE),
  );
  const rounds = await mapPool(chunks, 2, async (group) => {
    meter.signal?.throwIfAborted();
    const sources = safeSources(research, new Set(group.map((g) => g.label)));
    return buildSealedSet({ ...brief, objectives: group }, sources, meter);
  });
  const items = distinctItems(rounds.flatMap((round) => round.items));
  const tested = new Set(items.map((item) => item.objective));
  return {
    format: "course-holdout-v1",
    items,
    missing: objectives.filter((o) => !tested.has(o.label)),
    dropped: rounds.flatMap((round) => round.dropped),
    line: sealedLine(items),
  };
}

export function withhold(library: Library, test: Awaited<ReturnType<typeof holdout>>): Library {
  const sealedSourceIds = new Set(library.sealedSourceIds);
  const hidden = hiddenQuestions(test.items);
  for (const item of test.items) {
    if (item.sourceId) sealedSourceIds.add(item.sourceId);
  }
  for (const p of library.passages) if (hidden(p.text)) sealedSourceIds.add(p.sourceId);
  const passages = library.passages.filter((p) => !sealedSourceIds.has(p.sourceId));
  return { passages, sealedSourceIds };
}
