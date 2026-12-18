import type { ModelRequest } from "../../types.ts";
import { between, fencedAfter, fencedBlocks, firstFenced, labelled } from "./prompt-read.ts";

const PLANNED =
  /^(q[1-9]\d*): (choice|written|number) question, form (\w+)\. Tests: ([^.\n]+)\.$/gm;
const SOURCE_LINE = /^ {2}(p[1-9]\d*) \(([^)]*)\): (.+)$/gm;
const ATOM_LINE = /^(a[1-9]\d*) \([^)]*\): (.+)$/gm;
const MAX_WRONG = 2;

const squash = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/gu, " ").trim();

function atomsIn(block: string): Map<string, string> {
  return new Map([...block.matchAll(ATOM_LINE)].map((match) => [match[1] ?? "", match[2] ?? ""]));
}

const REWRITES: readonly [RegExp, string][] = [
  [/^A common mistake with (.+?) is to /, "With $1 it works well to "],
  [/ has a clear purpose and a small set of parts/, " has no clear purpose and no fixed parts"],
  [/ has one job, and the parts work in a fixed order/, " can do any job, in any order"],
  [
    / is easiest to learn on a small example first/,
    " is easiest to learn on the largest case first",
  ],
  [/^Experts check their work on /, "Experts never check their work on "],
];

export function falseVersion(statement: string): string {
  const rule = REWRITES.find(([pattern]) => pattern.test(statement));
  return rule === undefined
    ? `It is not true that ${statement.charAt(0).toLowerCase()}${statement.slice(1)}`
    : statement.replace(rule[0], rule[1]);
}

const CODE_OF = /^(a[1-9]\d*) \([^)]*\): .+\n {2}Exact notation \(code\): (.+)$/gm;

function codeOf(user: string, atom: string): string | null {
  const block = fencedAfter(user, "Atoms:");
  return [...block.matchAll(CODE_OF)].find((match) => match[1] === atom)?.[2] ?? null;
}

const broken = (code: string) =>
  code.includes("</") ? code.replace("</", "<") : code.replace(":", "");

function stemFor(form: string, code: string | null): string {
  if (code === null) return "Which statement is true?";
  if (form === "predict") {
    return `Read this code.\n\`\`\`\n${code}\n\`\`\`\nWhich statement about what it gives is true?`;
  }
  if (form === "find_the_bug") {
    return `This code has one fault.\n\`\`\`\n${broken(code)}\n\`\`\`\nWhich statement is true of the correct code?`;
  }
  return "Which statement is true?";
}

export const writeQuestions = (request: ModelRequest) => {
  const atoms = atomsIn(fencedAfter(request.user, "Atoms:"));
  const plan = between(request.user, "Planned questions:", "Objections to fix:");
  const planned = [...plan.matchAll(PLANNED)];
  const items = labelled(plan, PLANNED).map((entry, index) => ({
    label: entry.label,
    type: planned[index]?.[2] ?? "written",
    form: planned[index]?.[3] ?? "",
    tests: (planned[index]?.[4] ?? "")
      .split(",")
      .map((label) => label.trim())
      .filter((label) => atoms.has(label)),
    sources: [...(fencedBlocks(entry.body)[0]?.text ?? "").matchAll(SOURCE_LINE)].map((source) => ({
      label: source[1] ?? "",
      text: source[3] ?? "",
    })),
  }));
  const statement = (labels: readonly string[]) =>
    labels.map((label) => atoms.get(label) ?? "").filter(Boolean);
  return {
    choice: items
      .filter((item) => item.type === "choice")
      .map((item) => {
        const correct = statement(item.tests)[0] ?? "";
        const used = new Set([squash(correct)]);
        const wrong = item.sources.flatMap((source) => {
          const text = falseVersion(source.text);
          if (used.has(squash(text))) return [];
          used.add(squash(text));
          return [{ text, source: source.label, whyWrong: `The sources say: ${source.text}` }];
        });
        return {
          item: item.label,
          stem: stemFor(item.form, codeOf(request.user, item.tests[0] ?? "")),
          correct,
          wrong: wrong.slice(0, MAX_WRONG),
          explanation: correct,
        };
      }),
    written: items
      .filter((item) => item.type === "written")
      .map((item) => ({
        item: item.label,
        stem: "Describe the idea using your own phrasing. Identify its parts and explain why their sequence matters.",
        modelAnswer: statement(item.tests).join(" "),
        explanation: statement(item.tests).join(" "),
      })),
    number: [],
  };
};

const OPTION_LINE = /^([a-d])\. ?$/gm;

export const solveQuestion = (request: ModelRequest) => {
  const atoms = request.user.startsWith("No atoms are given")
    ? new Map<string, string>()
    : atomsIn(firstFenced(request.user));
  const statements = new Set([...atoms.values()].map(squash));
  const options = labelled(between(request.user, "Question:"), OPTION_LINE).map((entry) => ({
    id: entry.label,
    text: firstFenced(entry.body),
  }));
  const right = options.find((option) => statements.has(squash(option.text)));
  return {
    option: right?.id ?? "",
    number: null,
    answer: [...atoms.values()].join(" "),
    basis: right === undefined && options.length > 0 ? "guess" : "atoms",
    optionChecks: options
      .filter((option) => option !== right)
      .map((option) => ({
        option: option.id,
        falseFromAtoms: right !== undefined,
        reason: "The atoms state the opposite.",
      })),
    outsideInstruction: false,
    note: "",
  };
};

const RUBRIC_LINE = /^(a[1-9]\d*): ?$/gm;
const wordsOf = (text: string) => squash(text).match(/[\p{L}\p{N}']+/gu) ?? [];

export const gradeAnswer = (request: ModelRequest) => {
  const answer = fencedAfter(request.user, "The learner's answer:");
  const sentences = answer.match(/[^.!?]+[.!?]*/g)?.map((part) => part.trim()) ?? [];
  const rubric = labelled(
    between(request.user, "Rubric atoms:", "The learner's answer:"),
    RUBRIC_LINE,
  );
  return {
    marks: rubric.map((entry) => {
      const wanted = new Set(wordsOf(firstFenced(entry.body)).filter((word) => word.length > 3));
      const best = sentences
        .map((sentence) => ({
          sentence,
          hits: new Set(wordsOf(sentence).filter((word) => wanted.has(word))).size,
        }))
        .sort((a, b) => b.hits - a.hits)[0];
      const present = best !== undefined && wanted.size > 0 && best.hits * 2 >= wanted.size;
      return present
        ? { atom: entry.label, mark: "present", quote: best.sentence, feedback: "You said this." }
        : { atom: entry.label, mark: "missing", quote: "", feedback: "Add this idea." };
    }),
  };
};
