import { askAgent } from "../atoms/ask.ts";
import {
  type Checker,
  checkerCompany,
  type Metered,
  type Writer,
  writerCompany,
} from "../atoms/deps.ts";
import { PromptBlock, prompt } from "../atoms/prompt.ts";
import {
  type CodeRunner,
  type CodeTaskRecord,
  checkLine,
  codeSolveRecord,
  codeSolveTool,
  codeTaskLanguage,
  codeTaskOf,
  codeTaskRecord,
  codeTaskTool,
  filesOf,
} from "./code-task.ts";
import { atomsBlock, type LabelledItem, type Labels } from "./labels.ts";
import type { CodeTaskDraft, QuestionTopic } from "./types.ts";
import { briefBlock, objectionsBlock, type QuestionBrief } from "./write.ts";

const CODE_WRITER_MAX_TOKENS = 12000;
const CODE_SOLVER_MAX_TOKENS = 4000;

export interface CodeWriteRequest {
  readonly brief: QuestionBrief;
  readonly topic: QuestionTopic;
  readonly labels: Labels;
  readonly items: readonly LabelledItem[];
  readonly objections: ReadonlyMap<string, string>;
}

export interface CodeWritten {
  readonly drafts: readonly CodeTaskDraft[];
  readonly problems: ReadonlyMap<string, string>;
  readonly madeBy: Writer;
  readonly model: string;
}

function languageOf(entry: LabelledItem, topic: QuestionTopic) {
  const atom = topic.atoms.find((candidate) => candidate.id === entry.item.atomIds[0]);
  return atom === undefined ? null : codeTaskLanguage(atom.notation);
}

function itemsBlock(items: readonly LabelledItem[], labels: Labels, topic: QuestionTopic) {
  return PromptBlock.join(
    items.map((entry) => {
      const tested = PromptBlock.join(
        entry.item.atomIds.map((id) => PromptBlock.reference(labels.atoms.get(id) ?? "a1")),
        ", ",
      );
      const language = PromptBlock.word(languageOf(entry, topic) ?? "html");
      return prompt`${PromptBlock.reference(entry.label)}: code task in ${language}. Tests: ${tested}.`;
    }),
    "\n",
  );
}

function unanswered(record: CodeTaskRecord, items: readonly LabelledItem[]): string | null {
  const wanted = new Set(items.map((entry) => entry.label));
  const given = record.tasks.map((task) => task.item);
  const named = [
    ...[...wanted].filter((label) => given.filter((item) => item === label).length !== 1),
    ...given.filter((label) => !wanted.has(label)),
  ];
  return named.length === 0
    ? null
    : `every planned code task must be written exactly once; check ${[...new Set(named)].join(", ")}`;
}

export function writerAtomIds(
  topic: QuestionTopic,
  items: readonly LabelledItem[],
): ReadonlySet<string> {
  const known = new Set(topic.atoms.map((atom) => atom.id));
  const tested = items.flatMap((entry) => entry.item.atomIds).filter((id) => known.has(id));
  const own = topic.atoms.filter((atom) => atom.fromUpload !== true).map((atom) => atom.id);
  return new Set([...own, ...tested]);
}

export async function writeCodeTasks(
  request: CodeWriteRequest,
  meter: Metered,
): Promise<CodeWritten> {
  const { items, topic, labels, brief } = request;
  const answer = await askAgent(meter, {
    agent: "questionWriter",
    promptFolder: "questions",
    prompt: "code-task-writer-v1.md",
    values: {
      brief: briefBlock(brief),
      atoms: atomsBlock(topic, labels, writerAtomIds(topic, items)),
      items: itemsBlock(items, labels, topic),
      objections: objectionsBlock(items, request.objections),
    },
    tool: codeTaskTool,
    record: codeTaskRecord,
    label: `code task writer (${topic.name})`,
    maxTokens: CODE_WRITER_MAX_TOKENS,
    validate: (record) => unanswered(record, items),
  });
  const problems = new Map<string, string>();
  const drafts: CodeTaskDraft[] = [];
  for (const entry of items) {
    const found = answer.value.tasks.find((task) => task.item === entry.label);
    const language = languageOf(entry, topic);
    if (found === undefined || language === null) {
      problems.set(entry.item.id, "the code task was not written for a web language");
      continue;
    }
    const made = codeTaskOf(found, entry.item, language);
    if (typeof made === "string") problems.set(entry.item.id, made);
    else drafts.push(made);
  }
  return { drafts, problems, madeBy: writerCompany(answer.model), model: answer.model };
}

export interface CodeSolveResult {
  readonly problem: string | null;
  readonly checkedBy: Checker;
  readonly giveaway: boolean;
}

function taskBlock(draft: CodeTaskDraft) {
  const { codeKey } = draft;
  const checks = [
    ...codeKey.checks.map((check, index) => `${index + 1}. ${checkLine(check)}`),
    `Checks as data: ${JSON.stringify(codeKey.checks)}`,
  ].join("\n");
  const starter = JSON.stringify({
    html: codeKey.starter.html ?? "",
    css: codeKey.starter.css ?? "",
    js: codeKey.starter.js ?? "",
  });
  return prompt`${draft.stem}
Language: ${PromptBlock.word(codeKey.language)}
Checks your code must pass:
${checks}
Starter code:
${starter}`;
}

export async function solveCodeTask(
  draft: CodeTaskDraft,
  topic: QuestionTopic,
  labels: Labels,
  meter: Metered,
  run: CodeRunner,
): Promise<CodeSolveResult> {
  const known = new Set(topic.atoms.map((atom) => atom.id));
  const solved = await askAgent(meter, {
    agent: "questionSolver",
    promptFolder: "questions",
    prompt: "code-task-solver-v1.md",
    values: {
      atoms: atomsBlock(topic, labels, new Set(draft.plan.atomIds.filter((id) => known.has(id)))),
      task: taskBlock(draft),
    },
    tool: codeSolveTool,
    record: codeSolveRecord,
    label: `code task solver (${draft.plan.id})`,
    maxTokens: CODE_SOLVER_MAX_TOKENS,
  });
  const checkedBy = checkerCompany(meter, "questionSolver", solved.model);
  if (solved.value.outsideInstruction) {
    return {
      problem: "it tells the learner to do something outside learning",
      checkedBy,
      giveaway: false,
    };
  }
  const result = await run(filesOf(solved.value), draft.codeKey.checks);
  if (result.status === "passed") return { problem: null, checkedBy, giveaway: false };
  const problem =
    result.status === "stopped"
      ? `the solver's own code did not finish in the closed browser (${result.reason})`
      : "the solver's own code, written from the atoms, does not pass the checks";
  return { problem, checkedBy, giveaway: false };
}
