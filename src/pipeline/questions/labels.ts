import { PromptBlock, prompt } from "../atoms/prompt.ts";
import { TAUGHT } from "./plan.ts";
import type { PlanItem, QuestionAtom, QuestionTopic, TopicPlan, WrongSource } from "./types.ts";

interface LabelledSource {
  readonly label: string;
  readonly source: WrongSource;
}

export interface LabelledItem {
  readonly label: string;
  readonly item: PlanItem;
  readonly sources: readonly LabelledSource[];
  readonly contrast: string | null;
}

export interface Labels {
  readonly atoms: ReadonlyMap<string, string>;
  readonly items: readonly LabelledItem[];
}

export function labelPlan(topic: QuestionTopic, plan: TopicPlan): Labels {
  const taught = topic.atoms.filter((atom) => TAUGHT.has(atom.status));
  const atoms = new Map(taught.map((atom, index) => [atom.id, `a${index + 1}`]));
  let sourceCount = 0;
  const items = plan.items.map((item, index): LabelledItem => {
    const sources = item.sources.map((source) => {
      sourceCount += 1;
      return { label: `p${sourceCount}`, source };
    });
    return {
      label: `q${index + 1}`,
      item,
      sources,
      contrast: item.contrast ? `o${index + 1}` : null,
    };
  });
  return { atoms, items };
}

const ref = (label: string) => PromptBlock.reference(label);

function atomLine(atom: QuestionAtom, label: string): string {
  const base = `${label} (${atom.kind}): ${atom.statement}`;
  return atom.notation === null
    ? base
    : `${base}\n  Exact notation (${atom.notation.format}): ${atom.notation.text}`;
}

export function atomsBlock(topic: QuestionTopic, labels: Labels, only?: ReadonlySet<string>) {
  const lines = topic.atoms.flatMap((atom) => {
    const label = labels.atoms.get(atom.id);
    return label !== undefined && (only === undefined || only.has(atom.id))
      ? [atomLine(atom, label)]
      : [];
  });
  return PromptBlock.fenced("atoms", lines.join("\n"));
}

export type SourceLayout = "combined" | "separate";

function sourceLines(entry: LabelledItem, layout: SourceLayout) {
  const sources = entry.sources.map((source) =>
    source.source.from === "misconception"
      ? `  ${source.label} (a misconception this topic corrects): ${source.source.atom.statement}`
      : `  ${source.label} (a true fact from a neighbouring idea): ${source.source.atom.statement}`,
  );
  if (layout === "separate") {
    const lines = [];
    if (sources.length) {
      lines.push(prompt`  Use only the listed p labels for wrong answers. Use each label once.`);
      lines.push(PromptBlock.fenced("atoms", sources.join("\n")));
    }
    const other = entry.item.contrast?.atom;
    if (other) {
      const match = entry.sources.find((row) => row.source.atom.id === other.id);
      lines.push(
        match
          ? prompt`  Comparison only. Compare with the idea at ${ref(match.label)}. It supplies no additional wrong answer.`
          : prompt`  Comparison only. This fact cannot be used as a wrong-answer source.\n${PromptBlock.fenced("atoms", other.statement)}`,
      );
    }
    return lines;
  }
  const contrast =
    entry.contrast !== null && entry.item.contrast !== null
      ? [
          `  ${entry.contrast} (the nearest neighbour to tell apart): ${entry.item.contrast.atom.statement}`,
        ]
      : [];
  const given = [...sources, ...contrast];
  return given.length
    ? [
        prompt`  Wrong-answer sources and contrast, each source used at most once:`,
        PromptBlock.fenced("atoms", given.join("\n")),
      ]
    : [];
}

function itemBlock(entry: LabelledItem, labels: Labels, layout: SourceLayout) {
  const { item } = entry;
  const tested = PromptBlock.join(
    item.atomIds.map((id) => ref(labels.atoms.get(id) ?? "a1")),
    ", ",
  );
  const form = PromptBlock.word(item.form ?? item.type);
  const lines = [
    prompt`${ref(entry.label)}: ${PromptBlock.word(item.type)} question, form ${form}. Tests: ${tested}.`,
  ];
  if (item.disputed) {
    lines.push(
      prompt`  Sources disagree about this atom. Do not ask for the contested value. Ask which statement says that sources disagree about it.`,
    );
  }
  if (item.form === "predict") {
    lines.push(
      prompt`  Copy the tested atom's exact code into the stem inside a fenced block that starts and ends with three backticks, then ask what it gives.`,
    );
  }
  if (item.form === "find_the_bug") {
    lines.push(
      prompt`  Put the tested atom's code with exactly one fault into the stem inside a fenced block that starts and ends with three backticks. The correct answer names that fault.`,
    );
  }
  lines.push(...sourceLines(entry, layout));
  return PromptBlock.join(lines, "\n");
}

export function itemsBlock(
  items: readonly LabelledItem[],
  labels: Labels,
  layout: SourceLayout = "separate",
) {
  return PromptBlock.join(
    items.map((entry) => itemBlock(entry, labels, layout)),
    "\n\n",
  );
}
