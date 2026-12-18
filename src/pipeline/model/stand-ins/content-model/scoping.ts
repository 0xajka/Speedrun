import { capitalizeInitial } from "../../../display/initial.ts";
import type { ModelRequest } from "../../types.ts";
import { standInOutline, standInSubject } from "../course-content.ts";
import { between, fencedAfter, fencedBlocks } from "./prompt-read.ts";

const EXAM = /\b(exam|test|AP|IB|SAT|ACT|GCSE|certification)\b/i;
const SKILL = /\b(build|code|program|make|write|cook|bake|draw|play|speak|use)\b/i;
const THOROUGH = /thorough|deep|detail|complete|full|everything/i;
const MIN_GOAL_LETTERS = 3;

export const classifyGoal = (request: ModelRequest) => {
  const goal = fencedAfter(request.user, "The goal:");
  const unclear = goal.replace(/[^\p{L}]/gu, "").length < MIN_GOAL_LETTERS;
  return {
    kind: unclear ? null : EXAM.test(goal) ? "exam" : SKILL.test(goal) ? "skill" : "interest",
    unclear,
    freshness: "stable",
    subjects: unclear ? [] : [standInSubject(goal)],
    requestLanguage: "en",
    needs: [],
  };
};

function personAnswers(user: string): string[] {
  const conversation = between(user, "The conversation so far:", "Fill the brief.");
  const blocks = fencedBlocks(conversation);
  return [...conversation.matchAll(/^Person: ?$/gm)].flatMap((match) => {
    const block = blocks.find((fenced) => fenced.at > match.index);
    return block === undefined ? [] : [block.text];
  });
}

const QUESTIONS = [
  {
    missing: ["audience", "startsFrom"],
    question: (subject: string) =>
      `Who is this course for, and what do you already know about ${subject}?`,
    choices: ["I'm a complete beginner", "I know the basics already"],
  },
  {
    missing: ["depth"],
    question: () => "Do you want a quick overview or a thorough course?",
    choices: ["A quick overview", "A thorough course"],
  },
];

export const fillBrief = (request: ModelRequest) => {
  const subject = standInSubject(fencedAfter(request.user, "The goal:"));
  const answers = personAnswers(request.user);
  const next = QUESTIONS[answers.length];
  return {
    goal: `After this course I can explain ${subject}`,
    anchor: null,
    audience: answers[0] ?? "a curious adult",
    startsFrom: answers[0] ?? "nothing yet",
    depth: THOROUGH.test(answers[1] ?? "") ? "working" : "survey",
    inScope: [subject],
    outOfScope: [],
    deadline: null,
    role: "learner",
    evidence: `explain the main ideas of ${subject} in their own words`,
    missing: next?.missing ?? [],
    question: next?.question(subject) ?? null,
    choices: next?.choices ?? [],
  };
};

export const draftOutline = (request: ModelRequest) => {
  const subject = fencedAfter(request.user, "In scope:");
  const startsFrom = fencedAfter(request.user, "Starts from:");
  const depth = fencedAfter(request.user, "Depth:");
  const outline = standInOutline(subject, [
    startsFrom,
    depth === "working" ? "a thorough course" : "a quick overview",
  ]);
  return { title: capitalizeInitial(subject), units: outline.units };
};
