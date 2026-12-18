import { cosine } from "../atoms/packet.ts";
import type { StoreQuestionForm } from "../store/types.ts";
import { codeTaskLanguage } from "./code-task.ts";
import type {
  Neighbour,
  PlanItem,
  QuestionAtom,
  QuestionTopic,
  QuestionType,
  TopicPlan,
  WrongSource,
} from "./types.ts";

export const TAUGHT: ReadonlySet<string> = new Set(["kept", "fixed", "disputed"]);
const WRONG_ANSWER_SOURCES = 3;
const RUBRIC_LINES = 6;
const RUBRIC_PRIORITY = ["definition", "relation", "fact", "step", "limit", "example"];

const isTaught = (atom: QuestionAtom) => TAUGHT.has(atom.status);
const isTestable = (atom: QuestionAtom) => isTaught(atom) && atom.kind !== "misconception";

function nearness(a: QuestionAtom, b: QuestionAtom): number {
  if (!a.embedding || !b.embedding) return 0;
  return cosine(a.embedding, b.embedding);
}

interface Match {
  readonly candidate: Neighbour;
  readonly score: number;
}

const byScore = (a: Match, b: Match) => b.score - a.score;

function closest(atom: QuestionAtom, candidates: readonly Neighbour[]): Match[] {
  const best: Match[] = [];
  for (const candidate of candidates) {
    if (candidate.atom.id === atom.id || candidate.atom.status === "disputed") continue;
    const score = nearness(atom, candidate.atom);
    const last = best.at(-1);
    if (best.length === WRONG_ANSWER_SOURCES && last && score <= last.score) continue;
    best.push({ candidate, score });
    best.sort(byScore);
    if (best.length > WRONG_ANSWER_SOURCES) best.pop();
  }
  return best;
}

interface Candidates {
  readonly local: readonly Neighbour[];
  readonly pool: readonly Neighbour[];
  readonly misconceptions: readonly WrongSource[];
}

function alternatives(atom: QuestionAtom, candidates: Candidates) {
  const local = closest(atom, candidates.local);
  const outside = closest(atom, candidates.pool);
  const contrast = [...local, ...outside].sort(byScore)[0]?.candidate ?? null;
  const sources = [...candidates.misconceptions];
  for (const { candidate } of [...outside, ...local].sort(byScore)) {
    if (sources.length === WRONG_ANSWER_SOURCES) break;
    sources.push({
      ref: `s${sources.length + 1}`,
      from: "neighbour",
      atom: candidate.atom,
      topicName: candidate.topicName,
    });
  }
  return { sources, contrast };
}

interface Draft {
  readonly type: QuestionType;
  readonly form: StoreQuestionForm | null;
  readonly atoms: readonly QuestionAtom[];
  readonly name: string;
  readonly contrast?: Neighbour | null;
  readonly disputed?: boolean;
  readonly sources?: readonly WrongSource[];
}

function item(draft: Draft): PlanItem {
  return {
    id: `${draft.name}:${draft.atoms.map((atom) => atom.id).join("+")}`,
    type: draft.type,
    form: draft.form,
    atomIds: draft.atoms.map((atom) => atom.id),
    sources: draft.sources ?? [],
    contrast: draft.contrast ?? null,
    disputed: draft.disputed ?? false,
  };
}

function atomItems(
  atom: QuestionAtom,
  candidates: Candidates,
): { items: PlanItem[]; single: boolean } {
  const { sources, contrast } = alternatives(atom, candidates);
  const choice = (form: StoreQuestionForm, contrast: Neighbour | null = null) =>
    item({ type: "choice", form, atoms: [atom], name: form, sources, contrast });
  if (atom.status === "disputed") {
    return {
      items: [
        item({
          type: "choice",
          form: "tell_apart",
          atoms: [atom],
          name: "disputed",
          sources,
          disputed: true,
        }),
      ],
      single: true,
    };
  }
  const application = atom.kind === "relation" || atom.kind === "limit";
  const items = [choice(application ? "application" : "recall")];
  if (atom.kind === "example" || atom.kind === "step") items.push(choice("application"));
  else if (contrast) items.push(choice("tell_apart", contrast));
  if (atom.notation?.format === "latex") {
    items.push(item({ type: "number", form: null, atoms: [atom], name: "number" }));
  }
  if (atom.notation?.format === "code") {
    items.push(choice("predict"), choice("find_the_bug"));
    if (!atom.fromUpload && codeTaskLanguage(atom.notation) !== null) {
      items.push(item({ type: "code", form: null, atoms: [atom], name: "code" }));
    }
  }
  return { items, single: items.length === 1 };
}

function rubricAtoms(atoms: readonly QuestionAtom[]): QuestionAtom[] {
  if (atoms.length <= RUBRIC_LINES) return [...atoms];
  const byPriority = Array.from({ length: RUBRIC_PRIORITY.length + 1 }, (): number[] => []);
  for (const [position, atom] of atoms.entries()) {
    const rank = RUBRIC_PRIORITY.indexOf(atom.kind);
    byPriority.at(rank)?.push(position);
  }
  const selected = new Set(byPriority.flat().slice(0, RUBRIC_LINES));
  return atoms.filter((_, position) => selected.has(position));
}

export function planTopic(topic: QuestionTopic, pool: readonly Neighbour[]): TopicPlan {
  const testable = topic.atoms.filter(isTestable);
  if (testable.length === 0) return { items: [], singleForm: [] };
  const candidates: Candidates = {
    pool,
    local: testable.map((atom) => ({ topicName: topic.name, atom })),
    misconceptions: topic.atoms
      .filter((atom) => atom.kind === "misconception" && isTaught(atom))
      .slice(0, WRONG_ANSWER_SOURCES)
      .map((atom, index) => ({
        ref: `s${index + 1}`,
        from: "misconception",
        atom,
        topicName: null,
      })),
  };
  const perAtom = testable.map((atom) => ({ atom, ...atomItems(atom, candidates) }));
  const steps = testable.filter((atom) => atom.kind === "step");
  const order =
    steps.length >= 2 ? [item({ type: "choice", form: "order", atoms: steps, name: "order" })] : [];
  const rubric = rubricAtoms(testable.filter((atom) => atom.status !== "disputed"));
  const whole =
    rubric.length === 0
      ? []
      : [item({ type: "written", form: null, atoms: rubric, name: "topic" })];
  return {
    items: [...perAtom.flatMap((entry) => entry.items), ...order, ...whole],
    singleForm: perAtom
      .filter((entry) => entry.single && entry.atom.status !== "disputed")
      .map((entry) => entry.atom.id),
  };
}
