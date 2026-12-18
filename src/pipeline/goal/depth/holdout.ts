import type { Metered } from "../../atoms/deps.ts";
import type { AtomBrief, Library } from "../../atoms/library.ts";
import { EXAM_BATCH_SIZE } from "../../atoms/mapping/exam.ts";
import { plainMaths } from "../../atoms/notation/latex.ts";
import { mathsTokens } from "../../atoms/notation/tokens.ts";
import { cleanPageText } from "../../research/clean.ts";
import type { PageReader } from "../../research/page.ts";
import type { ResearchRun } from "../../research/session.ts";
import { sha256 } from "../../run/inputs-hash.ts";
import { mapPool } from "../../run/pool.ts";
import { type BuiltSealedItem, buildSealedSet, sealedLine } from "../../sealed/build.ts";

const OPERAND = /^(?:\.?\p{N}|[()]|(?:\p{L}|pi)(?:_[\p{L}\d]+)?$)/u;
const OPERATOR = /^(?:\p{Sm}|!=|<=|>=|[()*/^_%-])$/u;
const WORD_HYPHEN = /(?<=\p{L}{2})(?<!\bpi)-(?=\d)/gu;
const LIST_MARKER = /(?:^|(?<=:))[ \t]*(?:\(?(?:\d+|[a-z])[.)]|[*•])[ \t]+/gimu;
const DASH_BULLET = /^[ \t]*-[ \t]+(?=\p{L}+[ \t]+\p{L})|(?<=\n)[ \t]*-[ \t]+/gmu;

function isOperand(token: string, operator: string) {
  return OPERAND.test(token) || (/[*/^]/u.test(operator) && /^\p{L}/u.test(token));
}

export function questionKey(text: string): string {
  const normalized = plainMaths(text).normalize("NFKC").toLowerCase().replaceAll("⁄", "/");
  const tokens = mathsTokens(normalized.replace(WORD_HYPHEN, " "));
  let key = "";
  let joinNext = false;
  for (const [i, token] of tokens.entries()) {
    const operator = OPERATOR.test(token);
    const joinLeft = operator && isOperand(tokens[i - 1] ?? "", token);
    const next = tokens[i + 1] ?? "";
    const joinRight = operator && (isOperand(next, token) || next === "-" || next === "+");
    if (joinRight || (joinLeft && /[)%]/u.test(token)) || !/^\p{P}$/u.test(token)) {
      key += joinNext || joinLeft ? token : ` ${token}`;
    }
    joinNext = joinRight;
  }
  return key.trim();
}

export function hiddenQuestions(items: readonly { readonly text: string }[]) {
  const hidden = [...new Set(items.map((item) => questionKey(item.text)).filter(Boolean))];
  const containsQuestion = (text: string) => {
    const body = ` ${questionKey(text)} `;
    return hidden.some(
      (q) =>
        body.includes(` ${q} `) ||
        body.includes(` (${q} `) ||
        body.includes(` ${q}) `) ||
        body.includes(` (${q}) `),
    );
  };
  return (text: string) => {
    if (containsQuestion(text)) return true;
    const unlisted = text.replace(LIST_MARKER, "").replace(DASH_BULLET, "");
    return unlisted !== text && containsQuestion(unlisted);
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
